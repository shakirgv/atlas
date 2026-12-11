import { tr } from "@/lib/i18n";
import "server-only";
import sharp from "sharp";
import type { ServerSupabase } from "@/lib/supabase/server";
import { BUCKETS } from "@/lib/config";
import { getCountry } from "@/lib/countries";
import { safeFetch, trackUnsplashDownload, type CoverCandidate, type CoverKind, type CoverTarget } from "@/lib/cover-sources";

export { commonsCandidates, findCover, findWikiImage, isAllowedImageUrl, isUnsplashDownloadLocation, pickerCandidates } from "@/lib/cover-sources";
export type { CoverCandidate, CoverKind, CoverTarget } from "@/lib/cover-sources";

/** Build the lookup queries for an entity (see CLAUDE.md §6). */
export async function coverQueries(supabase: ServerSupabase, kind: CoverKind, id: string): Promise<CoverTarget | null> {
  if (kind === "country") {
    const { data } = await supabase.from("trip_countries").select("country_code").eq("id", id).maybeSingle();
    const c = getCountry(data?.country_code);
    if (!c) return null;
    const qs = [`Tourism in ${c.name}`];
    if (c.capital[0]) qs.push(c.capital[0], `${c.capital[0]}, ${c.name}`);
    return { kind, queries: qs, label: c.name };
  }
  if (kind === "city") {
    const { data } = await supabase.from("cities").select("name, trip_country_id, trip_countries(country_code)").eq("id", id).maybeSingle();
    if (!data) return null;
    const tc = data.trip_countries as unknown as { country_code: string } | null;
    const country = getCountry(tc?.country_code)?.name;
    // Country-qualified first so "Batman" finds the city in Türkiye, not the superhero.
    return {
      kind,
      queries: country ? [`${data.name}, ${country}`, `${data.name} (city)`, data.name] : [data.name],
      label: country ? `${data.name}, ${country}` : data.name,
    };
  }
  if (kind === "place") {
    const { data } = await supabase.from("places").select("name, lat, lng, cities(name)").eq("id", id).maybeSingle();
    if (!data) return null;
    const city = (data.cities as unknown as { name: string } | null)?.name;
    return {
      kind,
      queries: city ? [`${data.name}, ${city}`, data.name] : [data.name],
      label: data.name,
      place: { name: data.name, city: city ?? null, lat: data.lat, lng: data.lng },
    };
  }
  const { data } = await supabase.from("trips").select("title").eq("id", id).maybeSingle();
  if (!data) return null;
  return { kind, queries: [data.title], label: data.title };
}

const TABLE = { trip: "trips", country: "trip_countries", city: "cities", place: "places" } as const;

/** Download → resize to WebP with sharp → upload to Storage → set cover_path + photos row. */
export async function storeCover(
  supabase: ServerSupabase,
  userId: string,
  kind: CoverKind,
  entityId: string,
  candidate: CoverCandidate,
  opts: { onlyIfEmpty?: boolean } = {},
) {
  const res = await safeFetch(candidate.url, { headers: { Accept: "image/*" }, timeoutMs: 20000 });
  if (!res.ok) throw new Error(tr("errors.imageDownloadFailed", { status: res.status }));
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > 30 * 1024 * 1024) throw new Error(tr("errors.imageTooLarge"));
  const input = Buffer.from(await res.arrayBuffer());
  const img = sharp(input, { failOn: "none" }).rotate();
  const full = await img.clone().resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
  const thumb = await img.clone().resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  const id = crypto.randomUUID();
  const base = `${userId}/${kind}/${entityId}/${id}`;
  const path = `${base}.webp`;
  const thumbPath = `${base}_thumb.webp`;
  const bucket = supabase.storage.from(BUCKETS.photos);
  const up1 = await bucket.upload(path, full.data, { contentType: "image/webp", upsert: false });
  if (up1.error) throw new Error(up1.error.message);
  const up2 = await bucket.upload(thumbPath, thumb, { contentType: "image/webp", upsert: false });
  if (up2.error) throw new Error(up2.error.message);
  await supabase.from("photos").insert({
    entity_type: kind,
    entity_id: entityId,
    path,
    thumb_path: thumbPath,
    width: full.info.width,
    height: full.info.height,
    // "wikimedia" means any downloaded stock cover (Wikimedia, Unsplash or Foursquare), not a photo
    // I took: recap, photo pins and the attribution lookup rely on it. The provider credit is in attribution.
    source: "wikimedia",
    attribution: candidate.attribution,
    caption: candidate.title,
  });
  // onlyIfEmpty: the background job never replaces a cover set in the meantime.
  const update = supabase.from(TABLE[kind]).update({ cover_path: path }).eq("id", entityId);
  await (opts.onlyIfEmpty ? update.is("cover_path", null) : update);
  if (candidate.downloadLocation) await trackUnsplashDownload(candidate.downloadLocation);
  return { path };
}
