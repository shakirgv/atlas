import "server-only";
import { tr } from "@/lib/i18n";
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
import { compareText } from "@/lib/format";

/**
 * Background enrichment: coordinates for places added without them, and covers for countries, cities and
 * places that have none. Runs with the service-role client (the cron has no user session), so every query
 * that should be one person's is filtered by `userId` when one is given.
 */

type Db = SupabaseClient<Database>;

export const GEOCODE_BATCH = 25;
export const COVER_BATCH = 10;
export const MIGRATION_008 = () => tr("errors.sqlStepEnrichment", { file: "supabase/migrations/008_background_enrichment.sql" });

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

const COVER_COLS = "cover_path, cover_status, cover_attempts, cover_checked_at, cover_error, user_id";

/**
 * The route to work on. With `tripIds`, only those trips (a sample trip too, when asked for by name);
 * otherwise every trip except sample trips, which are left alone unless chosen.
 */
async function loadRoute(db: Db, userId?: string, tripIds?: string[]) {
  const mine = <Q extends { eq: (c: "user_id", v: string) => Q }>(q: Q) => (userId ? q.eq("user_id", userId) : q);
  const allTrips = await pageAll((a, b) => mine(db.from("trips").select("id, start_date, end_date, created_at, is_sample")).range(a, b));
  const trips = tripIds ? allTrips.filter((t) => tripIds.includes(t.id)) : allTrips.filter((t) => !t.is_sample);
  const keep = new Set(trips.map((t) => t.id));
  const countries = (await pageAll((a, b) => mine(db.from("trip_countries").select(`id, trip_id, country_code, order_index, ${COVER_COLS}`)).range(a, b))).filter((c) => keep.has(c.trip_id));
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
  opts: { userId?: string; tripIds?: string[]; geocodeSize?: number; coverSize?: number; deadline: number },
): Promise<BatchResult> {
  const out = emptyResult();
  const now = Date.now();
  const route = await loadRoute(db, opts.userId, opts.tripIds);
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
export async function runEnrichment(db: Db, opts: { userId?: string; tripIds?: string[]; budgetMs: number; maxRounds?: number }) {
  const started = Date.now();
  const deadline = started + opts.budgetMs;
  const meter = await new Meter(usageStore(db)).init();
  const total = emptyResult();
  let rounds = 0;
  // A round takes up to ~60 s (25 places at Photon's 1 per second, plus covers); don't start one without room.
  while (rounds < (opts.maxRounds ?? 20) && deadline - Date.now() > 45_000) {
    const r = await runBatch(db, meter, { userId: opts.userId, tripIds: opts.tripIds, deadline });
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

const gaveUp = (status: string | null, attempts: number) => isFailed({ status, attempts, checkedAt: null });
const norm = (s: string) => s.trim().toLowerCase();

/**
 * What is still missing within a scope (one trip, or all trips), counted once per real thing: a country
 * in three trips is one country, a city is its name in its country, a place its name in its city. A thing
 * counts as missing when any of its rows still lacks the value.
 */
export async function enrichmentStatus(db: Db, userId: string, tripId: string | null = null): Promise<EnrichmentStatus> {
  const route = await loadRoute(db, userId, tripId ? [tripId] : undefined);
  const places = must(
    await selectInBatches(
      route.cities.map((c) => c.id),
      (chunk) => db.from("places").select("id, name, city_id, lat, lng, cover_path, geocode_status, geocode_attempts, geocode_error, cover_status, cover_attempts, cover_error").in("city_id", chunk),
    ),
  );
  const code = (tcId: string) => route.countryById.get(tcId)?.country_code.trim() ?? "";
  const cityKey = (cityId: string) => {
    const c = route.cityById.get(cityId);
    return c ? `${code(c.trip_country_id)}|${norm(c.name)}` : cityId;
  };
  const unique = <T,>(rows: T[], key: (r: T) => string) => new Set(rows.map(key)).size;

  const placesNoCoords = places.filter((p) => p.lat === null || p.lng === null);
  const meter = await new Meter(usageStore(db)).init();
  const usage = PROVIDERS.map((p) => ({ provider: p, ...meter.used(p), daily: LIMITS[p].daily, hourly: LIMITS[p].hourly ?? null }));

  const failed: FailedItem[] = [];
  const seen = new Set<string>();
  const add = (key: string, item: FailedItem) => {
    if (seen.has(key)) return;
    seen.add(key);
    failed.push(item);
  };
  for (const c of route.countries) if (!c.cover_path && gaveUp(c.cover_status, c.cover_attempts)) add(`country|${code(c.id)}`, { kind: "country", id: c.id, name: getCountry(code(c.id))?.name ?? code(c.id), reason: (c as { cover_error?: string | null }).cover_error ?? null, href: `/countries/${c.id}` });
  for (const c of route.cities) if (!c.cover_path && gaveUp(c.cover_status, c.cover_attempts)) add(`city|${cityKey(c.id)}`, { kind: "city", id: c.id, name: c.name, reason: (c as { cover_error?: string | null }).cover_error ?? null, href: `/cities/${c.id}` });
  for (const p of places) {
    if ((p.lat === null || p.lng === null) && gaveUp(p.geocode_status, p.geocode_attempts)) add(`coords|${cityKey(p.city_id)}|${norm(p.name)}`, { kind: "place-coords", id: p.id, name: p.name, reason: p.geocode_error, href: `/places?open=${p.id}` });
    if (!p.cover_path && gaveUp(p.cover_status, p.cover_attempts)) add(`place|${cityKey(p.city_id)}|${norm(p.name)}`, { kind: "place", id: p.id, name: p.name, reason: p.cover_error, href: `/places?open=${p.id}` });
  }
  failed.sort((a, b) => a.kind.localeCompare(b.kind) || compareText(a.name, b.name));

  return {
    placesMissingCoords: unique(placesNoCoords, (p) => `${cityKey(p.city_id)}|${norm(p.name)}`),
    coversMissing: {
      countries: unique(route.countries.filter((c) => !c.cover_path), (c) => code(c.id)),
      cities: unique(route.cities.filter((c) => !c.cover_path), (c) => cityKey(c.id)),
      places: unique(places.filter((p) => !p.cover_path), (p) => `${cityKey(p.city_id)}|${norm(p.name)}`),
    },
    usage,
    failed,
  };
}
