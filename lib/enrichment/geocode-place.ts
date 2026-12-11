import { tr } from "@/lib/i18n";
/**
 * Find coordinates for one place in the background: TomTom, then Photon, then Nominatim, keeping only an
 * answer within MAX_KM of the place's city. No I/O of its own besides the injected search functions.
 */
import { haversineKm } from "@/lib/utils";
import type { Fetcher, GeoQuery, GeoResult } from "@/lib/geocode";
import { QuotaError, type Meter } from "@/lib/enrichment/meter";

export const MAX_KM = 50;

export type GeoSearch = (input: GeoQuery, fetcher: Fetcher) => Promise<GeoResult[]>;
export type GeoSearches = { tomtom: GeoSearch | null; photon: GeoSearch; nominatim: GeoSearch };
type GeoName = keyof GeoSearches;

export type PlaceJob = {
  name: string;
  city: string;
  countryName: string | null;
  countryCode: string | null;
  center: { lat: number; lng: number };
};

export type GeoOutcome =
  | { status: "found"; lat: number; lng: number; address: string | null; provider: GeoName; km: number }
  | { status: "not_found"; reason: string }
  | { status: "error"; reason: string };

/** The best result (in the provider's order) within `km` of the centre and in the right country, if any. */
export function pickNear(results: GeoResult[], center: { lat: number; lng: number }, countryCode: string | null, km = MAX_KM) {
  for (const r of results) {
    if (!Number.isFinite(r.lat) || !Number.isFinite(r.lng)) continue;
    if (countryCode && r.countryCode && r.countryCode !== countryCode.toUpperCase()) continue;
    const d = haversineKm(center, { lat: r.lat, lng: r.lng });
    if (d <= km) return { result: r, km: d };
  }
  return null;
}

const statusOf = (e: unknown) => (e && typeof e === "object" && "status" in e ? (e as { status: number | null }).status : null);

/**
 * Try each provider that is under its cap. A provider that answers but has nothing near the city counts as
 * a real "no"; one that is capped, rate-limited or down makes the outcome "error" so it is retried later.
 */
export async function geocodePlace(job: PlaceJob, meter: Meter, searches: GeoSearches): Promise<GeoOutcome> {
  const input: GeoQuery = {
    q: [job.name, job.city, job.countryName].filter(Boolean).join(", "),
    layer: "any",
    country: job.countryCode ?? undefined,
    lat: job.center.lat,
    lng: job.center.lng,
  };
  const fetcher = meter.fetcher() as Fetcher;
  const order: GeoName[] = ["tomtom", "photon", "nominatim"];
  let answered = 0;
  let farthest: number | null = null;
  const problems: string[] = [];
  for (const name of order) {
    const search = searches[name];
    if (!search) continue;
    if (!meter.canUse(name)) {
      problems.push(`${name} capped`);
      continue;
    }
    try {
      const results = await search(input, fetcher);
      answered++;
      const hit = pickNear(results, job.center, job.countryCode);
      if (hit) return { status: "found", lat: hit.result.lat, lng: hit.result.lng, address: hit.result.address, provider: name, km: hit.km };
      for (const r of results) {
        const d = haversineKm(job.center, { lat: r.lat, lng: r.lng });
        if (Number.isFinite(d)) farthest = farthest === null ? d : Math.min(farthest, d);
      }
    } catch (e) {
      const status = statusOf(e);
      if (e instanceof QuotaError) problems.push(`${name} capped`);
      else {
        if (status === 429) meter.markLimited(name);
        problems.push(`${name} ${status ?? "unreachable"}`);
      }
    }
  }
  if (problems.length) return { status: "error", reason: problems.join(", ") };
  if (!answered) return { status: "error", reason: tr("settings.enrichment.noProvider") };
  return {
    status: "not_found",
    reason: farthest === null ? tr("settings.enrichment.noResults", { query: input.q }) : tr("settings.enrichment.tooFar", { distance: Math.round(farthest), city: job.city, limit: MAX_KM }),
  };
}

/** Coordinates for a city that has none, so its places have a centre to check against. */
export async function geocodeCity(
  city: { name: string; countryName: string | null; countryCode: string | null },
  meter: Meter,
  searches: GeoSearches,
): Promise<{ lat: number; lng: number } | "not_found" | "error"> {
  const input: GeoQuery = { q: [city.name, city.countryName].filter(Boolean).join(", "), layer: "city", country: city.countryCode ?? undefined };
  const fetcher = meter.fetcher() as Fetcher;
  let failed = false;
  for (const name of ["tomtom", "photon", "nominatim"] as GeoName[]) {
    const search = searches[name];
    if (!search) continue;
    if (!meter.canUse(name)) {
      failed = true;
      continue;
    }
    try {
      const rs = (await search(input, fetcher)).filter((r) => !city.countryCode || !r.countryCode || r.countryCode === city.countryCode.toUpperCase());
      if (rs[0]) return { lat: rs[0].lat, lng: rs[0].lng };
    } catch (e) {
      if (statusOf(e) === 429) meter.markLimited(name);
      failed = true;
    }
  }
  return failed ? "error" : "not_found";
}
