import "server-only";
import { unstable_cache } from "next/cache";
import { USER_AGENT } from "@/lib/config";

type PhotonProps = { name?: string; city?: string; town?: string; village?: string; county?: string; state?: string; country?: string; type?: string };

/** "Mahé, Seychelles": the nearest town (or island, or region) and the country, in English. */
export function placeLabel(p: PhotonProps): string | null {
  const local = p.city ?? p.town ?? p.village ?? (p.type === "city" || p.type === "town" || p.type === "village" ? p.name : undefined) ?? p.county ?? p.state ?? p.name;
  const parts = [local, p.country].filter((x): x is string => Boolean(x && x.trim()));
  const unique = parts.filter((x, i) => parts.indexOf(x) === i);
  return unique.length ? unique.join(", ") : null;
}

const cached = unstable_cache(
  async (lat: number, lng: number): Promise<string | null> => {
    const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en&limit=1`;
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`Photon ${res.status}`);
    const json = (await res.json()) as { features?: { properties?: PhotonProps }[] };
    return placeLabel(json.features?.[0]?.properties ?? {});
  },
  ["photon-reverse-v1"],
  { revalidate: 30 * 86400 },
);

/** Rounded to about 1 km, so nearby photos share one lookup. Null when the service fails. */
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  try {
    return await cached(Math.round(lat * 100) / 100, Math.round(lng * 100) / 100);
  } catch {
    return null;
  }
}
