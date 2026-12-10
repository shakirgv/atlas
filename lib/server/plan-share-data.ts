import "server-only";
import { cache } from "react";
import { byNumber, selectInBatches } from "@/lib/in-batches";
import { findShare } from "@/lib/server/share-data";
import { isPackingShare } from "@/lib/packing-share";
import { buildPlanView, type PlanView } from "@/lib/share-plan";
import { createAdminClient } from "@/lib/supabase/admin";
import { tripCoverPath } from "@/lib/trip-view";

const need = <T>(res: { data: T | null; error: { message: string } | null }): T => {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
};

/**
 * The plan behind a token, or null. The token is looked up on every request. The service-role client
 * skips row security, so every query names the share's owner, and only the listed columns are read.
 */
export const loadPlanShare = cache(async (token: string) => {
  const share = await findShare(token, true);
  if (!share || share.kind !== "trip" || !share.target_id || isPackingShare(share.config)) return null;
  const admin = createAdminClient();
  const owner = share.user_id;
  const { data: trip } = await admin.from("trips").select("id, title, description, start_date, end_date, cover_path").eq("id", share.target_id).eq("user_id", owner).maybeSingle();
  if (!trip) return null;
  const countries = need(await admin.from("trip_countries").select("id, country_code, order_index, arrive_date, depart_date, cover_path").eq("trip_id", trip.id).eq("user_id", owner).order("order_index"));
  const ids = countries.map((c) => c.id);
  type City = Parameters<typeof buildPlanView>[0]["cities"][number] & { cover_path: string | null };
  type Day = Parameters<typeof buildPlanView>[0]["days"][number];
  type Item = Parameters<typeof buildPlanView>[0]["items"][number];
  const [cities, days, bookings] = await Promise.all([
    selectInBatches<City>(ids, (c) => admin.from("cities").select("id, trip_country_id, name, order_index, lat, lng, arrive_date, depart_date, cover_path").in("trip_country_id", c).eq("user_id", owner).order("order_index"), byNumber((x) => x.order_index)).then(need),
    selectInBatches<Day>(ids, (c) => admin.from("itinerary_days").select("id, trip_country_id, city_id, day_number, date, title").in("trip_country_id", c).eq("user_id", owner).order("day_number"), byNumber((x) => x.day_number)).then(need),
    // Only to blank these codes out of hand-typed titles.
    admin.from("bookings").select("confirmation_no").eq("trip_id", trip.id).eq("user_id", owner).then(need),
  ]);
  const items = need(await selectInBatches<Item>(days.map((d) => d.id), (c) => admin.from("itinerary_items").select("day_id, title, start_time, order_index").in("day_id", c).eq("user_id", owner).order("order_index"), byNumber((x) => x.order_index)));

  const coverPath = tripCoverPath(trip, countries, cities);
  const cover = coverPath ? (await admin.from("photos").select("attribution, source, entity_type").eq("path", coverPath).eq("user_id", owner).limit(1)).data?.[0] : undefined;
  // A receipt can never be the cover, whatever else goes wrong.
  const usable = coverPath && cover && cover.entity_type !== "expense" ? coverPath : null;

  const view: PlanView = buildPlanView({ trip, countries, cities, days, items, secrets: bookings.map((b) => b.confirmation_no) });
  return { share, view, coverPath: usable, attribution: usable && cover?.source === "wikimedia" ? cover.attribution : null };
});
