import "server-only";
import { cache } from "react";
import { buildPackingView, isPackingShare, parsePackingShareConfig } from "@/lib/packing-share";
import { findShare } from "@/lib/server/share-data";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PackingItem } from "@/lib/types";

/**
 * The packing list behind a token, or null. The service-role client skips row security, so every query
 * names the share's owner. Bookings and documents are never read.
 */
export const loadPackingShare = cache(async (token: string) => {
  const share = await findShare(token, true);
  if (!share || share.kind !== "trip" || !share.target_id || !isPackingShare(share.config)) return null;
  const admin = createAdminClient();
  const owner = share.user_id;
  const { data: trip } = await admin.from("trips").select("*").eq("id", share.target_id).eq("user_id", owner).maybeSingle();
  if (!trip) return null;
  const [{ data: items }, bags] = await Promise.all([
    admin.from("packing_items").select("*").eq("trip_id", trip.id).eq("user_id", owner).order("order_index"),
    admin.from("packing_bags").select("id, name, order_index").eq("trip_id", trip.id).eq("user_id", owner).order("order_index"),
  ]);
  const view = buildPackingView({
    trip: { title: trip.title, start_date: trip.start_date, end_date: trip.end_date, packing_prefs: trip.packing_prefs },
    // Links to bookings and documents never leave the server.
    items: ((items ?? []) as PackingItem[]).map((i) => ({ ...i, booking_id: null, document_id: null })),
    bags: bags.data ?? [],
    config: parsePackingShareConfig(share.config),
  });
  return { share, view };
});
