"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { photoMetaSchema, type PhotoMeta } from "@/lib/validation";
import { removeFiles, signPhotoPaths, unusedPhotoPaths } from "@/lib/storage";
import { fail, isMissingSchema, must, ok, refreshAll } from "@/actions/_util";
import { PHOTO_ENTITY_TYPES, type ActionResult, type PhotoEntityType } from "@/lib/types";

const TABLE: Record<PhotoEntityType, "trips" | "trip_countries" | "cities" | "places" | null> = {
  trip: "trips",
  country: "trip_countries",
  city: "cities",
  place: "places",
  memory: null,
  expense: null,
  dish: null,
};

/** Save photo rows after the browser uploaded the files to Storage. */
export async function savePhotos(
  entityType: PhotoEntityType,
  entityId: string,
  photos: PhotoMeta[],
  opts: { setCover?: boolean; skipRefresh?: boolean } = {},
): Promise<ActionResult<{ ids: string[] }>> {
  try {
    const { supabase, user } = await requireUser();
    const type = z.enum(PHOTO_ENTITY_TYPES).parse(entityType);
    const eid = z.uuid().parse(entityId);
    const list = z.array(photoMetaSchema).min(1).max(50).parse(photos);
    const prefix = `${user.id}/${type}/${eid}/`;
    if (list.some((p) => !p.path.startsWith(prefix) || (p.thumb_path && !p.thumb_path.startsWith(prefix)))) {
      throw new Error(tr("errors.invalidUploadPath"));
    }
    const existing = must(await supabase.from("photos").select("order_index").eq("entity_id", eid).order("order_index", { ascending: false }).limit(1));
    let next = (existing[0]?.order_index ?? -1) + 1;
    if (list.some((p) => p.medium_path && !p.medium_path.startsWith(prefix))) throw new Error(tr("errors.invalidUploadPath"));
    const insert = (withMedium: boolean) => {
      let order = next;
      return supabase
        .from("photos")
        .insert(list.map(({ medium_path, ...p }) => ({ ...p, ...(withMedium && medium_path ? { medium_path } : {}), caption: p.caption ?? null, entity_type: type, entity_id: eid, source: "upload" as const, order_index: order++ })))
        .select("id");
    };
    // Before migration 025 there is no medium_path column: the 1024 px copy is then simply not used.
    let res = await insert(true);
    if (res.error && isMissingSchema(res.error)) res = await insert(false);
    const rows = must(res);
    next += list.length;
    const table = TABLE[type];
    // Manual upload always overrides the cover.
    if (table && opts.setCover !== false) {
      must(await supabase.from(table).update({ cover_path: list[0]!.path }).eq("id", eid));
    }
    // A batch refreshes once at the end, instead of re-rendering the page for every photo.
    if (!opts.skipRefresh) refreshAll();
    return ok({ ids: rows.map((r) => r.id) });
  } catch (e) {
    return fail(e);
  }
}

export async function refreshAfterBatch(): Promise<ActionResult> {
  try {
    await requireUser();
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function updatePhotoCaption(id: string, caption: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    must(await supabase.from("photos").update({ caption: z.string().max(500).parse(caption) || null }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Set a photo as the cover of its entity (or of the memory's trip). */
export async function setPhotoAsCover(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const photo = must(await supabase.from("photos").select("*").eq("id", z.uuid().parse(id)).single());
    const type = photo.entity_type as PhotoEntityType;
    if (type === "expense") throw new Error(tr("errors.receiptNotCover"));
    if (type === "memory") {
      const mem = must(await supabase.from("memories").select("trip_id, city_id, trip_country_id").eq("id", photo.entity_id).single());
      if (mem.city_id) must(await supabase.from("cities").update({ cover_path: photo.path }).eq("id", mem.city_id));
      else if (mem.trip_country_id) must(await supabase.from("trip_countries").update({ cover_path: photo.path }).eq("id", mem.trip_country_id));
      else must(await supabase.from("trips").update({ cover_path: photo.path }).eq("id", mem.trip_id));
    } else {
      const table = TABLE[type]!;
      must(await supabase.from(table).update({ cover_path: photo.path }).eq("id", photo.entity_id));
    }
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Fresh signed URLs for the ZIP download, because a page may have been open longer than the URLs last. */
export async function receiptDownloadUrls(ids: string[]): Promise<ActionResult<Record<string, string>>> {
  try {
    const { supabase } = await requireUser();
    const list = z.array(z.uuid()).max(1000).parse(ids);
    const rows = must(await supabase.from("photos").select("id, path").eq("entity_type", "expense").in("id", list));
    const urls = await signPhotoPaths(supabase, rows.map((r) => r.path));
    return ok(Object.fromEntries(rows.flatMap((r) => (urls[r.path] ? [[r.id, urls[r.path]!]] : []))));
  } catch (e) {
    return fail(e);
  }
}

/** Manual geotag from the "Photos without location" tray. The GPS lives only in the database, never in the file. */
export async function setPhotoLocation(id: string, lat: number, lng: number): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).parse({ lat, lng });
    must(await supabase.from("photos").update(point).eq("id", z.uuid().parse(id)).neq("entity_type", "expense"));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deletePhoto(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const photo = must(await supabase.from("photos").select("*").eq("id", z.uuid().parse(id)).single());
    must(await supabase.from("photos").delete().eq("id", photo.id));
    const unused = await unusedPhotoPaths(supabase, [photo.path, photo.thumb_path, photo.medium_path ?? null]);
    await removeFiles(supabase, "photos", unused);
    // Clear covers that pointed at this file. A copy of a trip may still be using the same file.
    const gone = unused.includes(photo.path);
    await Promise.all(
      (["trips", "trip_countries", "cities", "places"] as const).map((t) => {
        const clear = supabase.from(t).update({ cover_path: null }).eq("cover_path", photo.path);
        return gone ? clear : clear.eq("id", photo.entity_id);
      }),
    );
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
