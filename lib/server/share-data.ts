import "server-only";
import { cache } from "react";
import { countryFlag, countryName } from "@/lib/countries";
import { todayIso } from "@/lib/dates";
import { computeStory } from "@/lib/recap";
import { withEffectiveStatus } from "@/lib/trip-status";
import { buildMemoryView, buildRecapView, buildTripView, isPlanShare, isShareValid, parseShareConfig, shareablePhotoIds, type PublicView } from "@/lib/share";
import { loadRecapInput } from "@/lib/server/recap";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { Share } from "@/lib/types";

type Admin = ReturnType<typeof createAdminClient>;

/** Photos attached to these memories from elsewhere on the trip, keyed to the memory like its own uploads. */
async function attachedPhotos(admin: Admin, memoryIds: string[], owner: string) {
  const { data } = await admin.from("photos").select("id, memory_id, entity_type, width, height, caption, lat, lng").in("memory_id", memoryIds).eq("user_id", owner).order("order_index");
  return (data ?? []).filter((p) => p.entity_type !== "memory" && p.entity_type !== "expense").map((p) => ({ id: p.id, entity_id: p.memory_id!, width: p.width, height: p.height, caption: p.caption, lat: p.lat, lng: p.lng }));
}

async function loadMemory(admin: Admin, share: Share, config: ReturnType<typeof parseShareConfig>): Promise<PublicView | null> {
  const owner = share.user_id;
  // "*" so a database before migration 025 (no is_private yet) still answers.
  const { data: memory } = await admin.from("memories").select("*").eq("id", share.target_id!).eq("user_id", owner).maybeSingle();
  // A memory made private after the link was created stops showing at once.
  if (!memory || memory.is_private || memory.is_draft) return null;
  const [{ data: city }, { data: place }, { data: tc }, { data: photos }] = await Promise.all([
    memory.city_id ? admin.from("cities").select("name, lat, lng").eq("id", memory.city_id).eq("user_id", owner).maybeSingle() : Promise.resolve({ data: null }),
    memory.place_id ? admin.from("places").select("name, lat, lng").eq("id", memory.place_id).eq("user_id", owner).maybeSingle() : Promise.resolve({ data: null }),
    memory.trip_country_id ? admin.from("trip_countries").select("country_code").eq("id", memory.trip_country_id).eq("user_id", owner).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("photos").select("id, entity_id, width, height, caption, lat, lng").eq("entity_type", "memory").eq("entity_id", memory.id).eq("user_id", owner).order("order_index"),
  ]);
  const code = tc?.country_code.trim();
  return buildMemoryView({ memory, city, place, country: code ? { code, name: countryName(code) } : null, photos: [...(photos ?? []), ...(await attachedPhotos(admin, [memory.id], owner))], config });
}

async function loadTrip(admin: Admin, share: Share, config: ReturnType<typeof parseShareConfig>, only?: { ids: string[] | null; title?: string }): Promise<PublicView | null> {
  const owner = share.user_id;
  const { data: trip } = await admin.from("trips").select("id, title, description, start_date, end_date, cover_path").eq("id", share.target_id!).eq("user_id", owner).maybeSingle();
  if (!trip) return null;
  if (only?.title) trip.title = only.title;
  const { data: tcs } = await admin.from("trip_countries").select("id, country_code, arrive_date, depart_date, order_index").eq("trip_id", trip.id).eq("user_id", owner).order("order_index");
  const ids = (tcs ?? []).map((t) => t.id);
  const [{ data: cities }, { data: memories }, { data: days }, { data: cover }] = await Promise.all([
    ids.length ? admin.from("cities").select("id, trip_country_id, name, lat, lng").in("trip_country_id", ids).eq("user_id", owner).order("order_index") : Promise.resolve({ data: [] }),
    admin.from("memories").select("*").eq("trip_id", trip.id).eq("user_id", owner).order("date"),
    config.include_itinerary && ids.length ? admin.from("itinerary_days").select("id, trip_country_id, title, day_number, date").in("trip_country_id", ids).eq("user_id", owner).order("day_number") : Promise.resolve({ data: [] }),
    trip.cover_path ? admin.from("photos").select("id, attribution").eq("path", trip.cover_path).eq("user_id", owner).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  // Private memories are never shared, even in a whole-trip link.
  const kept = (memories ?? []).filter((m) => !m.is_private && !m.is_draft && (!only?.ids || only.ids.includes(m.id)));
  const memoryIds = kept.map((m) => m.id);
  const dayIds = (days ?? []).map((d) => d.id);
  const [{ data: photos }, { data: items }] = await Promise.all([
    memoryIds.length ? admin.from("photos").select("id, entity_id, width, height, caption").eq("entity_type", "memory").in("entity_id", memoryIds).eq("user_id", owner).order("order_index") : Promise.resolve({ data: [] }),
    dayIds.length ? admin.from("itinerary_items").select("day_id, title, start_time, order_index").in("day_id", dayIds).eq("user_id", owner).order("order_index") : Promise.resolve({ data: [] }),
  ]);
  return buildTripView({
    trip,
    countries: (tcs ?? []).map((t) => {
      const code = t.country_code.trim();
      return { id: t.id, code, name: countryName(code), flag: countryFlag(code), arrive_date: t.arrive_date, depart_date: t.depart_date };
    }),
    cities: cities ?? [],
    memories: kept,
    photos: [...(photos ?? []), ...(memoryIds.length ? await attachedPhotos(admin, memoryIds, owner) : [])],
    days: days ?? [],
    items: items ?? [],
    cover: cover ? { id: cover.id, attribution: cover.attribution } : null,
    config,
  });
}

async function loadRecap(admin: Admin, share: Share, config: ReturnType<typeof parseShareConfig>): Promise<PublicView | null> {
  const owner = share.user_id;
  const [{ data: trips }, { data: settings }] = await Promise.all([admin.from("trips").select("*").eq("user_id", owner), admin.from("settings").select("*").eq("user_id", owner).maybeSingle()]);
  // A shared recap never shows the sample trip. Statuses follow the dates, as on every page.
  const list = withEffectiveStatus((trips ?? []).filter((t) => !t.is_sample), todayIso());
  const client = admin as unknown as ServerSupabase;
  const input = await loadRecapInput(client, { userId: owner, email: null, settings, baseCurrency: settings?.base_currency ?? "USD", trips: list });
  if (!share.year) return null;
  const story = computeStory(input, share.year);
  if (!story.slides.length) return null;
  // Money needs both: the link made with it, and the setting still on.
  const withMoney = { ...config, include_money: config.include_money && input.prefs.includeMoney };
  const ids = story.photos.slice(0, 12).map((p) => p.id);
  const { data: photos } = ids.length ? await admin.from("photos").select("id, entity_id, width, height, caption").in("id", ids).eq("user_id", owner) : { data: [] };
  return buildRecapView(story, photos ?? [], withMoney);
}

/**
 * The share, if its token is good. Unknown, revoked and expired all do the same single query and give
 * the same null, so a visitor can't tell them apart, by the answer or by its timing.
 */
export const findShare = cache(async (token: string, plan: boolean = false) => {
  if (!isSharingEnabled()) return null;
  const admin = createAdminClient();
  const { data } = await admin.from("shares").select("*").eq("token", token).maybeSingle();
  // A plan link only opens /share/, a story link only /s/.
  return data && isShareValid(data) && isPlanShare(data.config) === plan ? data : null;
});

/**
 * A "memories" link: every memory of one trip (target_id), or exactly the chosen ones. Chosen memories
 * are shown inside their trip; a choice across several trips uses the trip most of them belong to.
 */
async function loadMemories(admin: Admin, share: Share, config: ReturnType<typeof parseShareConfig>): Promise<PublicView | null> {
  if (share.target_id) return loadTrip(admin, share, { ...config, include_itinerary: false }, { ids: null, title: undefined });
  const ids = config.memory_ids;
  if (!ids.length) return null;
  const { data } = await admin.from("memories").select("id, trip_id").in("id", ids).eq("user_id", share.user_id);
  const counts = new Map<string, number>();
  for (const m of data ?? []) counts.set(m.trip_id, (counts.get(m.trip_id) ?? 0) + 1);
  const tripId = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!tripId) return null;
  return loadTrip(admin, { ...share, target_id: tripId }, { ...config, include_itinerary: false }, { ids });
}

export const loadPublicView = cache(async (share: Share): Promise<PublicView | null> => {
  const admin = createAdminClient();
  const config = parseShareConfig(share.config);
  if (share.kind === "memory") return share.target_id ? loadMemory(admin, share, config) : null;
  if (share.kind === "trip") return share.target_id ? loadTrip(admin, share, config) : null;
  if (share.kind === "memories") return loadMemories(admin, share, config);
  if (share.kind === "recap") return loadRecap(admin, share, config);
  return null;
});

/** A page view. Not atomic, which is fine for a personal view counter. */
export async function countView(share: Share) {
  const admin = createAdminClient();
  await admin.from("shares").update({ view_count: share.view_count + 1, last_viewed_at: new Date().toISOString() }).eq("id", share.id).is("revoked_at", null);
}

/** The storage path of a photo, only if this share may show it. */
export async function shareablePhotoPath(share: Share, view: PublicView, photoId: string, size: "thumb" | "full") {
  if (!shareablePhotoIds(view).has(photoId)) return null;
  const { data } = await createAdminClient().from("photos").select("path, thumb_path, entity_type").eq("id", photoId).eq("user_id", share.user_id).maybeSingle();
  // A receipt can't be reached this way, whatever else goes wrong.
  if (!data || data.entity_type === "expense") return null;
  return size === "thumb" ? (data.thumb_path ?? data.path) : data.path;
}
