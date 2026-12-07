import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { ServerSupabase } from "@/lib/supabase/server";
import { getCountry } from "@/lib/countries";
import { nominatim, photon, tomtom } from "@/lib/geocode";
import { coverQueries, findCover, storeCover } from "@/lib/cover";
import { coverFetch } from "@/lib/cover-sources";
import { selectInBatches } from "@/lib/in-batches";
import { must } from "@/actions/_util";
import { LIMITS, Meter, PROVIDERS, type Provider, type UsageStore } from "@/lib/enrichment/meter";
import { geocodeCity, geocodePlace, type GeoSearches } from "@/lib/enrichment/geocode-place";
import { cityRanks, countryRanks, isFailed, nextTracking, pickBatch, type Tracked } from "@/lib/enrichment/queue";

/**
 * Background enrichment: coordinates for places added without them, and covers for countries, cities and
 * places that have none. Runs with the service-role client (the cron has no user session), so every query
 * that should be one person's is filtered by `userId` when one is given.
 */

type Db = SupabaseClient<Database>;

export const GEOCODE_BATCH = 25;
export const COVER_BATCH = 10;
export const MIGRATION_008 = "Background enrichment needs one SQL step: run supabase/migrations/008_background_enrichment.sql in the Supabase SQL editor.";

const PAGE = 1000;

/** Every row of a query, 1,000 at a time (PostgREST's default cap). */
async function pageAll<T>(make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await make(from, from + PAGE - 1);
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

export function usageStore(db: Db): UsageStore {
  return {
    async load(since) {
      const { data, error } = await db.from("enrichment_usage").select("hour, provider, calls").gte("hour", since);
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return data ?? [];
    },
    async bump(provider, hour, calls) {
      await db.rpc("enrichment_bump", { p_provider: provider, p_hour: hour, p_calls: calls });
    },
  };
}

function searches(): GeoSearches {
  const key = process.env.TOMTOM_API_KEY?.trim();
  return { tomtom: key ? (input, f) => tomtom(input, key, f) : null, photon, nominatim };
}

const geoTracked = (p: { geocode_status: string | null; geocode_attempts: number; geocoded_at: string | null }): Tracked => ({
  status: p.geocode_status,
  attempts: p.geocode_attempts,
  checkedAt: p.geocoded_at,
});
const coverTracked = (r: { cover_status: string | null; cover_attempts: number; cover_checked_at: string | null }): Tracked => ({
  status: r.cover_status,
  attempts: r.cover_attempts,
  checkedAt: r.cover_checked_at,
});

const COVER_COLS = "cover_path, cover_status, cover_attempts, cover_checked_at, user_id";

async function loadRoute(db: Db, userId?: string) {
  const mine = <Q extends { eq: (c: "user_id", v: string) => Q }>(q: Q) => (userId ? q.eq("user_id", userId) : q);
  const trips = await pageAll((a, b) => mine(db.from("trips").select("id, start_date, created_at")).range(a, b));
  const countries = await pageAll((a, b) => mine(db.from("trip_countries").select(`id, trip_id, country_code, order_index, ${COVER_COLS}`)).range(a, b));
  const cities = must(
    await selectInBatches(
      countries.map((c) => c.id),
      (chunk) => db.from("cities").select(`id, name, lat, lng, trip_country_id, order_index, ${COVER_COLS}`).in("trip_country_id", chunk),
    ),
  );
  const countryRank = countryRanks(trips, countries);
  const cityRank = cityRanks(countryRank, cities);
  return { countries, cities, countryRank, cityRank, countryById: new Map(countries.map((c) => [c.id, c])), cityById: new Map(cities.map((c) => [c.id, c])) };
}

export type BatchResult = {
  geocoded: number;
  geocodeNotFound: number;
  geocodeErrors: number;
  covers: number;
  coverNotFound: number;
  coverErrors: number;
  /** Set when a run stopped early because providers' caps were reached. */
  capped: Provider[];
};

const emptyResult = (): BatchResult => ({ geocoded: 0, geocodeNotFound: 0, geocodeErrors: 0, covers: 0, coverNotFound: 0, coverErrors: 0, capped: [] });

const GEO: Provider[] = ["tomtom", "photon", "nominatim"];

/** One batch: up to `geocodeSize` places, then up to `coverSize` covers. */
export async function runBatch(
  db: Db,
  meter: Meter,
  opts: { userId?: string; geocodeSize?: number; coverSize?: number; deadline: number },
): Promise<BatchResult> {
  const out = emptyResult();
  const now = Date.now();
  const route = await loadRoute(db, opts.userId);
  const s = searches();
  const geoAvailable = () => GEO.some((p) => (p !== "tomtom" || s.tomtom) && meter.canUse(p));

  // ---------------------------------------------------------------- coordinates
  const cityIds = route.cities.map((c) => c.id);
  const missing = must(
    await selectInBatches(cityIds, (chunk) =>
      db.from("places").select("id, name, address, city_id, lat, lng, geocode_status, geocode_attempts, geocoded_at").in("city_id", chunk).or("lat.is.null,lng.is.null"),
    ),
  );
  const geoBatch = pickBatch(missing, (p) => route.cityRank.get(p.city_id) ?? 1e9, geoTracked, opts.geocodeSize ?? GEOCODE_BATCH, now);
  for (const place of geoBatch) {
    if (Date.now() > opts.deadline) break;
    if (!geoAvailable()) {
      out.capped.push(...GEO.filter((p) => !meter.canUse(p)));
      break;
    }
    const city = route.cityById.get(place.city_id);
    const country = city ? route.countryById.get(city.trip_country_id) : undefined;
    const code = country?.country_code.trim() ?? null;
    const countryName = getCountry(code)?.name ?? null;
    const record = async (status: "found" | "not_found" | "error", reason: string | null, extra: Database["public"]["Tables"]["places"]["Update"] = {}) => {
      const t = nextTracking(place.geocode_attempts, status, reason, Date.now());
      await db
        .from("places")
        .update({ ...extra, geocode_status: t.status, geocode_attempts: t.attempts, geocode_error: t.error, geocoded_at: t.at })
        .eq("id", place.id)
        // Never overwrite coordinates set by hand in the meantime.
        .or("lat.is.null,lng.is.null");
      if (status === "found") out.geocoded++;
      else if (status === "not_found") out.geocodeNotFound++;
      else out.geocodeErrors++;
    };
    if (!city) {
      await record("not_found", "Its city is missing");
      continue;
    }
    if (city.lat === null || city.lng === null) {
      const c = await geocodeCity({ name: city.name, countryName, countryCode: code }, meter, s);
      if (c === "error") {
        if (!geoAvailable()) break;
        await record("error", `Couldn't look up ${city.name}`);
        continue;
      }
      if (c === "not_found") {
        await record("not_found", `${city.name} has no coordinates and couldn't be found; set the city's location first`);
        continue;
      }
      await db.from("cities").update({ lat: c.lat, lng: c.lng }).eq("id", city.id).is("lat", null);
      city.lat = c.lat;
      city.lng = c.lng;
    }
    const res = await geocodePlace({ name: place.name, city: city.name, countryName, countryCode: code, center: { lat: city.lat, lng: city.lng } }, meter, s);
    if (res.status === "found") await record("found", null, { lat: res.lat, lng: res.lng, ...(place.address ? {} : { address: res.address }) });
    else if (res.status === "error" && !geoAvailable()) break; // every provider is capped: don't spend an attempt on it
    else await record(res.status, res.reason);
  }

  // ---------------------------------------------------------------- covers
  const coverPlaces = must(
    await selectInBatches(cityIds, (chunk) =>
      db.from("places").select(`id, city_id, lat, geocode_status, geocode_attempts, ${COVER_COLS}`).in("city_id", chunk).is("cover_path", null),
    ),
  );
  type Job = { kind: "country" | "city" | "place"; id: string; userId: string; attempts: number };
  const size = opts.coverSize ?? COVER_BATCH;
  const jobs: Job[] = [
    ...pickBatch(route.countries.filter((c) => !c.cover_path), (c) => route.countryRank.get(c.id) ?? 1e9, coverTracked, size, now).map((c) => ({ kind: "country" as const, id: c.id, userId: c.user_id, attempts: c.cover_attempts })),
    ...pickBatch(route.cities.filter((c) => !c.cover_path), (c) => route.cityRank.get(c.id) ?? 1e9, coverTracked, size, now).map((c) => ({ kind: "city" as const, id: c.id, userId: c.user_id, attempts: c.cover_attempts })),
    ...pickBatch(
      // A place waits for its coordinates (they find much better photos) unless geocoding has given up on it.
      coverPlaces.filter((p) => p.lat !== null || isFailed(geoTracked({ ...p, geocoded_at: null }))),
      (p) => route.cityRank.get(p.city_id) ?? 1e9,
      coverTracked,
      size,
      now,
    ).map((p) => ({ kind: "place" as const, id: p.id, userId: p.user_id, attempts: p.cover_attempts })),
  ].slice(0, size);

  const TABLE = { country: "trip_countries", city: "cities", place: "places" } as const;
  const sdb = db as unknown as ServerSupabase;
  const metered = meter.fetcher() as (input: string, init?: RequestInit) => Promise<Response>;
  for (const job of jobs) {
    if (Date.now() > opts.deadline) break;
    meter.resetBlocked();
    const record = async (status: "found" | "not_found" | "error", reason: string | null) => {
      const t = nextTracking(job.attempts, status, reason, Date.now());
      await db.from(TABLE[job.kind]).update({ cover_status: t.status, cover_attempts: t.attempts, cover_error: t.error, cover_checked_at: t.at }).eq("id", job.id);
      if (status === "found") out.covers++;
      else if (status === "not_found") out.coverNotFound++;
      else out.coverErrors++;
    };
    try {
      const target = await coverQueries(sdb, job.kind, job.id);
      if (!target) {
        await record("not_found", "Row not found");
        continue;
      }
      const candidate = await coverFetch.run(metered, () => findCover(target));
      if (!candidate) {
        if (meter.blocked.size) {
          // Capped or rate-limited, not a real miss: leave the row for the next run and stop covers for now.
          out.capped.push(...meter.blocked);
          break;
        }
        await record("not_found", "No photo found");
        continue;
      }
      // Only fill an empty cover: the person may have picked one since the batch started.
      const { data: fresh } = await db.from(TABLE[job.kind]).select("cover_path").eq("id", job.id).maybeSingle();
      if (!fresh || fresh.cover_path) continue;
      await coverFetch.run(metered, () => storeCover(sdb, job.userId, job.kind, job.id, { ...candidate, thumb: candidate.thumb ?? candidate.url }, { onlyIfEmpty: true }));
      await record("found", null);
    } catch (e) {
      await record("error", e instanceof Error ? e.message : "Failed");
    }
  }
  out.capped = [...new Set(out.capped)];
  return out;
}

const did = (r: BatchResult) => r.geocoded + r.geocodeNotFound + r.geocodeErrors + r.covers + r.coverNotFound + r.coverErrors;

/** Batches until the time budget is spent, nothing is left, or the caps stop progress. */
export async function runEnrichment(db: Db, opts: { userId?: string; budgetMs: number; maxRounds?: number }) {
  const started = Date.now();
  const deadline = started + opts.budgetMs;
  const meter = await new Meter(usageStore(db)).init();
  const total = emptyResult();
  let rounds = 0;
  // A round takes up to ~60 s (25 places at Photon's 1 per second, plus covers); don't start one without room.
  while (rounds < (opts.maxRounds ?? 20) && deadline - Date.now() > 45_000) {
    const r = await runBatch(db, meter, { userId: opts.userId, deadline });
    rounds++;
    for (const k of Object.keys(total) as (keyof BatchResult)[]) if (k !== "capped") total[k] += r[k];
    total.capped = [...new Set([...total.capped, ...r.capped])];
    if (!did(r)) break;
  }
  return { ...total, rounds, ms: Date.now() - started };
}

// ---------------------------------------------------------------- status for Settings

export type FailedItem = { kind: "place-coords" | "country" | "city" | "place"; id: string; name: string; reason: string | null; href: string };
export type EnrichmentStatus = {
  placesMissingCoords: number;
  coversMissing: { countries: number; cities: number; places: number };
  usage: { provider: Provider; today: number; daily: number; hour: number; hourly: number | null }[];
  failed: FailedItem[];
};

export async function enrichmentStatus(db: Db, userId: string): Promise<EnrichmentStatus> {
  const count = async (q: PromiseLike<{ count: number | null; error: { message: string; code?: string } | null }>) => {
    const { count: n, error } = await q;
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return n ?? 0;
  };
  const head = { count: "exact" as const, head: true };
  const [placesMissingCoords, countries, cities, places] = await Promise.all([
    count(db.from("places").select("id", head).eq("user_id", userId).or("lat.is.null,lng.is.null")),
    count(db.from("trip_countries").select("id", head).eq("user_id", userId).is("cover_path", null)),
    count(db.from("cities").select("id", head).eq("user_id", userId).is("cover_path", null)),
    count(db.from("places").select("id", head).eq("user_id", userId).is("cover_path", null)),
  ]);
  const meter = await new Meter(usageStore(db)).init();
  const usage = PROVIDERS.map((p) => ({ provider: p, ...meter.used(p), daily: LIMITS[p].daily, hourly: LIMITS[p].hourly ?? null }));

  const gaveUp = "status.eq.not_found,and(status.eq.error,attempts.gte.5)";
  const geoGaveUp = gaveUp.replace(/status/g, "geocode_status").replace(/attempts/g, "geocode_attempts");
  const coverGaveUp = gaveUp.replace(/status/g, "cover_status").replace(/attempts/g, "cover_attempts");
  const [geoFailed, countryFailed, cityFailed, placeCoverFailed] = await Promise.all([
    db.from("places").select("id, name, geocode_error").eq("user_id", userId).or(`and(or(lat.is.null,lng.is.null),or(${geoGaveUp}))`).order("name").limit(100),
    db.from("trip_countries").select("id, country_code, cover_error").eq("user_id", userId).is("cover_path", null).or(coverGaveUp).limit(100),
    db.from("cities").select("id, name, cover_error").eq("user_id", userId).is("cover_path", null).or(coverGaveUp).order("name").limit(100),
    db.from("places").select("id, name, cover_error").eq("user_id", userId).is("cover_path", null).or(coverGaveUp).order("name").limit(100),
  ]);
  for (const r of [geoFailed, countryFailed, cityFailed, placeCoverFailed]) if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  const failed: FailedItem[] = [
    ...(geoFailed.data ?? []).map((p) => ({ kind: "place-coords" as const, id: p.id, name: p.name, reason: p.geocode_error, href: `/places?open=${p.id}` })),
    ...(countryFailed.data ?? []).map((c) => ({ kind: "country" as const, id: c.id, name: getCountry(c.country_code.trim())?.name ?? c.country_code, reason: c.cover_error, href: `/countries/${c.id}` })),
    ...(cityFailed.data ?? []).map((c) => ({ kind: "city" as const, id: c.id, name: c.name, reason: c.cover_error, href: `/cities/${c.id}` })),
    ...(placeCoverFailed.data ?? []).map((p) => ({ kind: "place" as const, id: p.id, name: p.name, reason: p.cover_error, href: `/places?open=${p.id}` })),
  ];
  return { placesMissingCoords, coversMissing: { countries, cities, places }, usage, failed };
}
