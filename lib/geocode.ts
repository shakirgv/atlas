import { tr } from "@/lib/i18n";
/**
 * Place search for /api/geocode: TomTom Search first, Photon then Nominatim as the fallback.
 * Runs on the server only (it reads TOMTOM_API_KEY); `fetcher` is injectable for tests.
 */
import { USER_AGENT } from "@/lib/config";
import { formatOpeningHours, normalizeWebsite, type TomTomHours } from "@/lib/poi";

export type GeoResult = {
  id: string;
  name: string;
  label: string;
  lat: number;
  lng: number;
  countryCode: string | null;
  city: string | null;
  address: string | null;
  kind: string | null;
  /** Point-of-interest details, when the provider has them (TomTom does). */
  categories?: string[];
  phone?: string | null;
  url?: string | null;
  hours?: string | null;
};

export type GeoQuery = {
  q: string;
  layer: "city" | "any";
  country?: string;
  lat?: number;
  lng?: number;
  /** Ask for points of interest near the point, with their phone, website and opening hours. */
  poi?: boolean;
};

export type GeoProvider = "tomtom" | "photon" | "nominatim";

export type Fetcher = (url: URL, init: RequestInit) => Promise<Response>;

export class ProviderError extends Error {
  constructor(
    readonly provider: GeoProvider,
    readonly status: number | null,
    message: string,
  ) {
    super(message);
  }
}

const LIMIT = 6;
const TOMTOM_TIMEOUT = 4000;
const FALLBACK_TIMEOUT = 6000;

const join = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(", ");

/* ---------------------------------------------------------------- TomTom */

export type TomTomResult = {
  type: string;
  id: string;
  entityType?: string;
  position: { lat: number; lon: number };
  poi?: { name?: string; categories?: string[]; classifications?: { code?: string }[]; phone?: string; url?: string; openingHours?: TomTomHours };
  address?: {
    streetName?: string;
    municipality?: string;
    municipalitySubdivision?: string;
    countrySubdivision?: string;
    countrySubdivisionName?: string;
    country?: string;
    countryCode?: string;
    freeformAddress?: string;
  };
};

/** The name a Geography result is known by: the area itself, not its full address. */
function geographyName(r: TomTomResult): string | undefined {
  const a = r.address ?? {};
  switch (r.entityType) {
    case "Country":
      return a.country;
    case "CountrySubdivision":
      return a.countrySubdivisionName ?? a.countrySubdivision;
    case "Municipality":
      return a.municipality;
    case "MunicipalitySubdivision":
      return a.municipalitySubdivision;
    default:
      return undefined;
  }
}

export function fromTomTom(r: TomTomResult): GeoResult | null {
  const a = r.address ?? {};
  const freeform = a.freeformAddress?.trim() || null;
  const name = r.poi?.name?.trim() || geographyName(r) || freeform?.split(",")[0]?.trim();
  if (!name || !Number.isFinite(r.position?.lat) || !Number.isFinite(r.position?.lon)) return null;
  const city = a.municipality ?? null;
  const region = a.countrySubdivisionName ?? a.countrySubdivision;
  return {
    id: `t${r.id}`,
    name,
    label: join([name, city && city !== name ? city : null, region !== name ? region : null, a.country !== name ? a.country : null]) || name,
    lat: r.position.lat,
    lng: r.position.lon,
    countryCode: a.countryCode?.toUpperCase() ?? null,
    city,
    address: freeform,
    kind: r.poi?.categories?.[0] ?? (r.entityType ? r.entityType.toLowerCase() : r.type.toLowerCase()),
    ...(r.poi ? { categories: [...(r.poi.categories ?? []), ...(r.poi.classifications ?? []).map((c) => c.code ?? "")].filter(Boolean), phone: r.poi.phone?.trim() || null, url: normalizeWebsite(r.poi.url), hours: formatOpeningHours(r.poi.openingHours) } : {}),
  };
}

export function tomtomUrl(input: GeoQuery, key: string): URL {
  const url = new URL(`https://api.tomtom.com/search/2/search/${encodeURIComponent(input.q)}.json`);
  url.searchParams.set("key", key);
  url.searchParams.set("typeahead", "true");
  url.searchParams.set("limit", String(LIMIT));
  url.searchParams.set("language", "en-GB");
  if (input.layer === "city") {
    url.searchParams.set("idxSet", "Geo");
    url.searchParams.set("entityTypeSet", "Municipality");
  }
  if (input.country) url.searchParams.set("countrySet", input.country.toUpperCase());
  if (input.lat !== undefined && input.lng !== undefined) {
    url.searchParams.set("lat", String(input.lat));
    url.searchParams.set("lon", String(input.lng));
    // A place search near a city stays near it.
    if (input.poi) url.searchParams.set("radius", "30000");
  }
  if (input.poi) {
    url.searchParams.set("idxSet", "POI");
    url.searchParams.set("openingHours", "nextSevenDays");
  }
  return url;
}

export async function tomtom(input: GeoQuery, key: string, fetcher: Fetcher = fetch): Promise<GeoResult[]> {
  let res: Response;
  try {
    res = await fetcher(tomtomUrl(input, key), { signal: AbortSignal.timeout(TOMTOM_TIMEOUT) });
  } catch (e) {
    throw new ProviderError("tomtom", null, `TomTom unreachable: ${(e as Error).name}`);
  }
  // 403 is also what TomTom returns once the key's quota is used up; 429 is the rate limit.
  if (!res.ok) throw new ProviderError("tomtom", res.status, `TomTom ${res.status}`);
  const json = (await res.json()) as { results?: TomTomResult[] };
  return (json.results ?? []).map(fromTomTom).filter((r): r is GeoResult => Boolean(r));
}

/* ------------------------------------------------- TomTom: nearby help and reverse lookup (SOS) */

/** TomTom category ids for the SOS page's "Nearby help". */
export const HELP_CATEGORIES = { hospital: 7321, pharmacy: 9361, police: 9221 } as const;
export type HelpKind = keyof typeof HELP_CATEGORIES;
export type NearbyResult = GeoResult & { kind: HelpKind; distance: number | null };

export function nearbyUrl(kind: HelpKind, lat: number, lng: number, key: string, radius = 10_000, limit = 5): URL {
  const url = new URL("https://api.tomtom.com/search/2/nearbySearch/.json");
  url.searchParams.set("key", key);
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("radius", String(radius));
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("categorySet", String(HELP_CATEGORIES[kind]));
  url.searchParams.set("language", "en-GB");
  return url;
}

/** The nearest hospitals, pharmacies or police stations around a point, nearest first. */
export async function tomtomNearby(kind: HelpKind, lat: number, lng: number, key: string, fetcher: Fetcher = fetch): Promise<NearbyResult[]> {
  let res: Response;
  try {
    res = await fetcher(nearbyUrl(kind, lat, lng, key), { signal: AbortSignal.timeout(TOMTOM_TIMEOUT) });
  } catch (e) {
    throw new ProviderError("tomtom", null, `TomTom unreachable: ${(e as Error).name}`);
  }
  if (!res.ok) throw new ProviderError("tomtom", res.status, `TomTom ${res.status}`);
  const json = (await res.json()) as { results?: (TomTomResult & { dist?: number })[] };
  return (json.results ?? [])
    .map((r) => {
      const g = fromTomTom(r);
      return g ? { ...g, kind, distance: Number.isFinite(r.dist) ? Math.round(r.dist!) : null } : null;
    })
    .filter((r): r is NearbyResult => Boolean(r))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
}

export function reverseUrl(lat: number, lng: number, key: string): URL {
  const url = new URL(`https://api.tomtom.com/search/2/reverseGeocode/${lat},${lng}.json`);
  url.searchParams.set("key", key);
  url.searchParams.set("language", "en-GB");
  return url;
}

/** The nearest address to a point, as one line, or null. */
export async function tomtomReverse(lat: number, lng: number, key: string, fetcher: Fetcher = fetch): Promise<string | null> {
  let res: Response;
  try {
    res = await fetcher(reverseUrl(lat, lng, key), { signal: AbortSignal.timeout(TOMTOM_TIMEOUT) });
  } catch (e) {
    throw new ProviderError("tomtom", null, `TomTom unreachable: ${(e as Error).name}`);
  }
  if (!res.ok) throw new ProviderError("tomtom", res.status, `TomTom ${res.status}`);
  const json = (await res.json()) as { addresses?: { address?: { freeformAddress?: string; country?: string } }[] };
  const a = json.addresses?.[0]?.address;
  return [a?.freeformAddress, a?.country].filter(Boolean).join(", ") || null;
}

/* ---------------------------------------------------------------- Photon */

export type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    city?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    district?: string;
    type?: string;
    osm_value?: string;
  };
};

export function fromPhoton(f: PhotonFeature): GeoResult | null {
  const p = f.properties;
  if (!p.name) return null;
  const street = [p.street, p.housenumber].filter(Boolean).join(" ");
  return {
    id: `${p.osm_type ?? "x"}${p.osm_id ?? Math.random()}`,
    name: p.name,
    label: join([p.name, p.city && p.city !== p.name ? p.city : null, p.state, p.country]),
    lat: f.geometry.coordinates[1],
    lng: f.geometry.coordinates[0],
    countryCode: p.countrycode?.toUpperCase() ?? null,
    city: p.city ?? null,
    address: join([street, p.district, p.city, p.postcode, p.country]) || null,
    kind: p.osm_value ?? p.type ?? null,
  };
}

export async function photon(input: GeoQuery, fetcher: Fetcher): Promise<GeoResult[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", input.q);
  url.searchParams.set("limit", input.country ? "15" : "6");
  url.searchParams.set("lang", "en");
  if (input.layer === "city") url.searchParams.append("layer", "city");
  if (input.lat !== undefined && input.lng !== undefined) {
    url.searchParams.set("lat", String(input.lat));
    url.searchParams.set("lon", String(input.lng));
  }
  const res = await fetcher(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(FALLBACK_TIMEOUT) });
  if (!res.ok) throw new ProviderError("photon", res.status, `Photon ${res.status}`);
  const json = (await res.json()) as { features?: PhotonFeature[] };
  return (json.features ?? []).map(fromPhoton).filter((r): r is GeoResult => Boolean(r));
}

/* ------------------------------------------------------------- Nominatim */

let lastNominatim = 0;

export async function nominatim(input: GeoQuery, fetcher: Fetcher): Promise<GeoResult[]> {
  // Respect the 1 request / second policy.
  const wait = 1000 - (Date.now() - lastNominatim);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", input.q);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "6");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", "en");
  if (input.country) url.searchParams.set("countrycodes", input.country.toLowerCase());
  if (input.layer === "city") url.searchParams.set("featureType", "city");
  const res = await fetcher(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(FALLBACK_TIMEOUT) });
  if (!res.ok) throw new ProviderError("nominatim", res.status, `Nominatim ${res.status}`);
  type N = { place_id: number; name?: string; display_name: string; lat: string; lon: string; type?: string; address?: Record<string, string> };
  const json = (await res.json()) as N[];
  return json.map((n) => ({
    id: `n${n.place_id}`,
    name: n.name || n.display_name.split(",")[0]!,
    label: n.display_name,
    lat: Number(n.lat),
    lng: Number(n.lon),
    countryCode: n.address?.country_code?.toUpperCase() ?? null,
    city: n.address?.city ?? n.address?.town ?? n.address?.village ?? null,
    address: n.display_name,
    kind: n.type ?? null,
  }));
}

/* ----------------------------------------------------------------- Chain */

export type SearchOutcome = { results: GeoResult[]; provider: GeoProvider | null; error?: string };

export const unavailableMessage = () => tr("geocode.unavailable");

/**
 * TomTom when a key is set. Any TomTom failure (network, timeout, 403 quota, 429, 5xx) or an empty
 * answer falls through to Photon, and an empty or failed Photon answer to Nominatim.
 */
export async function searchPlaces(
  input: GeoQuery,
  opts: { tomtomKey?: string; fetcher?: Fetcher; log?: (msg: string) => void } = {},
): Promise<SearchOutcome> {
  const fetcher = opts.fetcher ?? fetch;
  const log = opts.log ?? ((m: string) => console.warn(m));
  const inCountry = (rs: GeoResult[]) =>
    input.country ? rs.filter((r) => !r.countryCode || r.countryCode === input.country!.toUpperCase()) : rs;

  if (opts.tomtomKey) {
    try {
      const rs = inCountry(await tomtom(input, opts.tomtomKey, fetcher));
      if (rs.length) return { results: rs.slice(0, LIMIT), provider: "tomtom" };
    } catch (e) {
      const status = e instanceof ProviderError ? e.status : null;
      log(`[geocode] TomTom failed (${status ?? (e as Error).message}); falling back to Photon`);
    }
  }
  try {
    const rs = inCountry(await photon(input, fetcher));
    if (rs.length) return { results: rs.slice(0, LIMIT), provider: "photon" };
  } catch {
    // fall through to Nominatim
  }
  try {
    const rs = await nominatim(input, fetcher);
    return { results: rs.slice(0, LIMIT), provider: "nominatim" };
  } catch {
    return { results: [], provider: null, error: unavailableMessage() };
  }
}
