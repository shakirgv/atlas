"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { ServerSupabase } from "@/lib/supabase/server";
import { fail, isMissingSchema, must, ok, refreshAll } from "@/actions/_util";
import { removeFiles } from "@/lib/storage";
import { fetchLinkMeta } from "@/lib/inspiration/link-meta";
import { CONFIDENT, DEFAULT_BOARD_NAME, INSPIRATION_STATUSES, MAX_CAPTION, SOURCE_LABEL, type InspirationSource } from "@/lib/inspiration/model";
import { check031, runExtraction, storeThumbnail, type ExtractionOutcome } from "@/lib/server/inspiration";
import { PLACE_CATEGORIES, type ActionResult } from "@/lib/types";

/* ------------------------------------------------------------------ boards */

async function defaultBoard(supabase: ServerSupabase) {
  const found = check031(await supabase.from("inspiration_boards").select("id").eq("is_default", true).maybeSingle()).data;
  if (found) return found.id;
  const res = await supabase.from("inspiration_boards").insert({ name: DEFAULT_BOARD_NAME, is_default: true }).select("id").single();
  // Two first saves at once: the unique index lets one win, and the other reads it.
  if (res.error) return must(await supabase.from("inspiration_boards").select("id").eq("is_default", true).single()).id;
  return res.data.id;
}

/** A real trip's own board, created the first time something is saved for that trip. */
async function tripBoard(supabase: ServerSupabase, tripId: string) {
  const found = check031(await supabase.from("inspiration_boards").select("id").eq("trip_id", tripId).maybeSingle()).data;
  if (found) return found.id;
  const trip = must(await supabase.from("trips").select("title, status").eq("id", tripId).single());
  if (trip.status === "dreaming") return defaultBoard(supabase);
  const res = await supabase.from("inspiration_boards").insert({ name: trip.title.slice(0, 80), trip_id: tripId }).select("id").single();
  if (res.error) return must(await supabase.from("inspiration_boards").select("id").eq("trip_id", tripId).single()).id;
  return res.data.id;
}

const boardName = z.string().trim().min(1, { error: () => tr("errors.server.inspiration.giveTheBoardAName") }).max(80);

export async function createBoard(name: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const row = check031(await supabase.from("inspiration_boards").insert({ name: boardName.parse(name) }).select("id").single()).data!;
    refreshAll();
    return ok({ id: row.id });
  } catch (e) {
    return fail(e);
  }
}

export async function renameBoard(id: string, name: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    check031(await supabase.from("inspiration_boards").update({ name: boardName.parse(name) }).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Deleting a board keeps its items: they move to Someday. */
export async function deleteBoard(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const bid = z.uuid().parse(id);
    const board = check031(await supabase.from("inspiration_boards").select("is_default").eq("id", bid).single()).data!;
    if (board.is_default) throw new Error(tr("errors.server.inspiration.somedayIsTheDefaultBoard"));
    const target = await defaultBoard(supabase);
    must(await supabase.from("inspiration_items").update({ board_id: target }).eq("board_id", bid));
    must(await supabase.from("inspiration_boards").delete().eq("id", bid));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/* ------------------------------------------------------------------ saving */

const optUuid = z.uuid().nullish().transform((v) => v ?? null);
const tags = z.array(z.string().trim().min(1).max(40)).max(20).default([]);

const saveSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("link"), url: z.string().trim().min(1, { error: () => tr("errors.server.inspiration.pasteALink") }).max(2000), note: z.string().trim().max(5000).nullish(), caption: z.string().trim().max(MAX_CAPTION).nullish(), title: z.string().trim().max(300).nullish(), tripId: optUuid, cityId: optUuid, boardId: optUuid, tags }),
  z.object({ type: z.literal("screenshot"), imagePath: z.string().min(1).max(500), note: z.string().trim().max(5000).nullish(), tripId: optUuid, cityId: optUuid, boardId: optUuid, tags }),
  z.object({ type: z.literal("note"), note: z.string().trim().min(1, { error: () => tr("errors.server.inspiration.writeANote") }).max(5000), title: z.string().trim().max(300).nullish(), tripId: optUuid, cityId: optUuid, boardId: optUuid, tags }),
]);
export type SaveInspirationInput = z.input<typeof saveSchema>;

/**
 * Saves a link, screenshot or note. A link's details are read on the server under the SSRF rules; a link to a
 * private or local address is refused. AI extraction is a separate call (extractInspiration), so the item is
 * on the board before it runs.
 */
export async function saveInspiration(input: SaveInspirationInput): Promise<ActionResult<{ id: string; hint: string | null }>> {
  try {
    const { supabase, user } = await requireUser();
    const data = saveSchema.parse(input);
    const board = data.boardId ?? (data.tripId ? await tripBoard(supabase, data.tripId) : await defaultBoard(supabase));
    let row: Record<string, unknown> = { type: data.type, note: data.note || null, trip_id: data.tripId, city_id: data.cityId, board_id: board, tags: data.tags };
    let thumbUrl: string | null = null;
    let hint: string | null = null;
    if (data.type === "link") {
      // Throws for an unsafe link (private address, localhost, a redirect to one): nothing is saved.
      const meta = await fetchLinkMeta(data.url, { instagramToken: process.env.INSTAGRAM_OEMBED_TOKEN?.trim() || null });
      // A caption I pasted wins over one that couldn't be read.
      const caption = data.caption || meta.caption;
      hint = caption && data.caption ? null : (meta.meta.hint ?? null);
      row = { ...row, url: meta.url, source: meta.source, title: data.title || meta.title, author: meta.author, caption, meta: { ...meta.meta, hint } };
      thumbUrl = meta.thumbnailUrl;
    } else if (data.type === "screenshot") {
      // Uploaded by the browser (optimised, EXIF stripped) into my own folder.
      if (!data.imagePath.startsWith(`${user.id}/inspiration/`)) throw new Error(tr("errors.server.inspiration.thatScreenshotUploadIsnT"));
      row = { ...row, image_path: data.imagePath, thumb_path: data.imagePath, source: "other", title: "Screenshot" };
    } else {
      row = { ...row, source: "other", title: data.title || null };
    }
    const saved = check031(await supabase.from("inspiration_items").insert(row as never).select("id").single()).data!;
    if (thumbUrl) {
      const path = await storeThumbnail(supabase, user.id, saved.id, thumbUrl);
      if (path) await supabase.from("inspiration_items").update({ thumb_path: path }).eq("id", saved.id);
    }
    refreshAll();
    return ok({ id: saved.id, hint });
  } catch (e) {
    return fail(e);
  }
}

/** AI place extraction for one item (Settings → AI → Inspiration extraction, within the monthly limit). */
export async function extractInspiration(itemId: string): Promise<ActionResult<ExtractionOutcome>> {
  try {
    const { supabase } = await requireUser();
    const out = await runExtraction(supabase, z.uuid().parse(itemId));
    refreshAll();
    return ok(out);
  } catch (e) {
    return fail(e);
  }
}

const patchSchema = z.object({
  note: z.string().trim().max(5000).nullish(),
  caption: z.string().trim().max(MAX_CAPTION).nullish(),
  title: z.string().trim().max(300).nullish(),
  tags: tags.optional(),
  status: z.enum(INSPIRATION_STATUSES).optional(),
  boardId: optUuid.optional(),
  tripId: optUuid.optional(),
  cityId: optUuid.optional(),
});

export async function updateInspiration(id: string, input: z.input<typeof patchSchema>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const p = patchSchema.parse(input);
    const patch: Record<string, unknown> = {};
    if (p.note !== undefined) patch.note = p.note || null;
    if (p.caption !== undefined) patch.caption = p.caption || null;
    if (p.title !== undefined) patch.title = p.title || null;
    if (p.tags !== undefined) patch.tags = p.tags;
    if (p.status !== undefined) patch.status = p.status;
    if (p.boardId !== undefined) patch.board_id = p.boardId;
    if (p.tripId !== undefined) patch.trip_id = p.tripId;
    if (p.cityId !== undefined) patch.city_id = p.cityId;
    // A caption I pasted for a link that had none clears the "paste the caption" hint.
    if (p.caption) {
      const cur = check031(await supabase.from("inspiration_items").select("meta").eq("id", z.uuid().parse(id)).single()).data!;
      patch.meta = { ...((cur.meta as Record<string, unknown>) ?? {}), hint: null };
    }
    check031(await supabase.from("inspiration_items").update(patch as never).eq("id", z.uuid().parse(id)));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** Opening a new item marks it Reviewed. */
export async function markInspirationReviewed(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    check031(await supabase.from("inspiration_items").update({ status: "reviewed" }).eq("id", z.uuid().parse(id)).eq("status", "new"));
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteInspiration(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const iid = z.uuid().parse(id);
    const row = check031(await supabase.from("inspiration_items").select("thumb_path, image_path").eq("id", iid).single()).data!;
    must(await supabase.from("inspiration_items").delete().eq("id", iid));
    await removeFiles(supabase, "photos", [row.thumb_path, row.image_path]);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/* ------------------------------------------------------------------ suggestions */

type Suggestion = { id: string; item_id: string; name: string; category: string; lat: number | null; lng: number | null; address: string | null; why: string | null; city_id: string | null; match_place_id: string | null; status: string };

async function suggestionWithItem(supabase: ServerSupabase, id: string) {
  const s = check031(await supabase.from("inspiration_suggestions").select("id, item_id, name, category, lat, lng, address, why, city_id, match_place_id, status").eq("id", z.uuid().parse(id)).single()).data as Suggestion;
  const item = must(await supabase.from("inspiration_items").select("id, url, title, source, status, meta").eq("id", s.item_id).single());
  return { s, item };
}

/** "Saved from" on the place: the item's title (or its site) and its link. */
function savedFrom(item: { url: string | null; title: string | null; source: string }) {
  let site: string | null = null;
  try {
    site = item.url ? new URL(item.url).hostname.replace(/^www\./, "") : null;
  } catch {}
  return { source: `Saved from: ${(item.title || site || SOURCE_LABEL[item.source as InspirationSource] || "Inspiration").slice(0, 200)}`, source_url: item.url };
}

async function markItemUsed(supabase: ServerSupabase, itemId: string) {
  await supabase.from("inspiration_items").update({ status: "used" }).eq("id", itemId).neq("status", "archived");
}

/**
 * Inserts a place, with the source columns when the SQL files that add them have run. Before 031 the link goes
 * into the notes; before 020 the source line does too.
 */
async function insertPlace(supabase: ServerSupabase, base: Record<string, unknown>, from: { source: string; source_url: string | null }) {
  let res = await supabase.from("places").insert({ ...base, ...from } as never).select("id").single();
  if (res.error && isMissingSchema(res.error)) res = await supabase.from("places").insert({ ...base, source: from.source, notes: [base.notes, from.source_url].filter(Boolean).join("\n\n") || null } as never).select("id").single();
  if (res.error && isMissingSchema(res.error)) res = await supabase.from("places").insert({ ...base, notes: [base.notes, from.source, from.source_url].filter(Boolean).join("\n\n") || null } as never).select("id").single();
  return must(res).id;
}

const overrideSchema = z.object({ name: z.string().trim().min(1).max(160).optional(), category: z.enum(PLACE_CATEGORIES).optional(), cityId: z.uuid().optional() }).default({});

/** Adds a suggestion as a new place (Want to go), with "Saved from" pointing back to the item. */
export async function addSuggestionAsPlace(id: string, override?: z.input<typeof overrideSchema>): Promise<ActionResult<{ placeId: string }>> {
  try {
    const { supabase } = await requireUser();
    const o = overrideSchema.parse(override);
    const { s, item } = await suggestionWithItem(supabase, id);
    if (s.status === "added" || s.status === "linked") throw new Error(tr("errors.server.inspiration.thisSuggestionIsAlreadyIn"));
    const cityId = o.cityId ?? s.city_id;
    if (!cityId) throw new Error(tr("errors.server.inspiration.pickATripCityFor"));
    const placeId = await insertPlace(supabase, { name: o.name ?? s.name, category: o.category ?? s.category, city_id: cityId, lat: s.lat, lng: s.lng, address: s.address, notes: s.why, status: "want" }, savedFrom(item));
    check031(await supabase.from("inspiration_suggestions").update({ status: "added", place_id: placeId, city_id: cityId, ...(o.name ? { name: o.name } : {}), ...(o.category ? { category: o.category } : {}) }).eq("id", s.id));
    await markItemUsed(supabase, item.id);
    refreshAll();
    return ok({ placeId });
  } catch (e) {
    return fail(e);
  }
}

/** Links a suggestion to a place I already have. The place gets "Saved from" only if it has no source yet. */
export async function linkSuggestion(id: string, placeId?: string): Promise<ActionResult<{ placeId: string }>> {
  try {
    const { supabase } = await requireUser();
    const { s, item } = await suggestionWithItem(supabase, id);
    const target = placeId ? z.uuid().parse(placeId) : s.match_place_id;
    if (!target) throw new Error(tr("errors.server.inspiration.pickThePlaceToLink"));
    const place = must(await supabase.from("places").select("id, source").eq("id", target).single());
    if (!place.source) {
      const res = await supabase.from("places").update(savedFrom(item) as never).eq("id", target);
      if (res.error && !isMissingSchema(res.error)) throw new Error(res.error.message);
    }
    check031(await supabase.from("inspiration_suggestions").update({ status: "linked", place_id: target }).eq("id", s.id));
    await markItemUsed(supabase, item.id);
    refreshAll();
    return ok({ placeId: target });
  } catch (e) {
    return fail(e);
  }
}

export async function setSuggestionStatus(id: string, status: "pending" | "dismissed"): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const st = z.enum(["pending", "dismissed"]).parse(status);
    // Only a suggestion that isn't in my places yet can be dismissed or brought back.
    check031(await supabase.from("inspiration_suggestions").update({ status: st }).eq("id", z.uuid().parse(id)).in("status", ["pending", "dismissed"]));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

const editSchema = z.object({ name: z.string().trim().min(1, { error: () => tr("validation.nameRequired") }).max(160), category: z.enum(PLACE_CATEGORIES), cityId: z.uuid().nullable() });

export async function editSuggestion(id: string, input: z.input<typeof editSchema>): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const e = editSchema.parse(input);
    check031(await supabase.from("inspiration_suggestions").update({ name: e.name, category: e.category, city_id: e.cityId }).eq("id", z.uuid().parse(id)).eq("status", "pending"));
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/**
 * "Add all confident": every pending suggestion at ≥ 0.8 with a trip city. A match to an existing place is
 * linked instead of added twice. Ones without a city are left for review.
 */
export async function addConfidentSuggestions(itemId: string): Promise<ActionResult<{ added: number; linked: number; skipped: number }>> {
  try {
    const { supabase } = await requireUser();
    const list = check031(await supabase.from("inspiration_suggestions").select("id, city_id, match_place_id, confidence").eq("item_id", z.uuid().parse(itemId)).eq("status", "pending")).data ?? [];
    let added = 0;
    let linked = 0;
    let skipped = 0;
    for (const s of list.filter((x) => (x.confidence ?? 0) >= CONFIDENT)) {
      const res = s.match_place_id ? await linkSuggestion(s.id) : s.city_id ? await addSuggestionAsPlace(s.id) : null;
      if (!res?.ok) skipped++;
      else if (s.match_place_id) linked++;
      else added++;
    }
    refreshAll();
    return ok({ added, linked, skipped });
  } catch (e) {
    return fail(e);
  }
}

const manualSchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("validation.nameRequired") }).max(160),
  category: z.enum(PLACE_CATEGORIES).default("sight"),
  cityId: z.uuid().nullable(),
  cityName: z.string().trim().max(120).nullish(),
  countryCode: z.string().regex(/^[A-Za-z]{2}$/).nullish(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  address: z.string().trim().max(300).nullish(),
});

/** A place I found myself (the place search inside the item), when AI is off or missed one. Waits for review like the rest. */
export async function addManualSuggestion(itemId: string, input: z.input<typeof manualSchema>): Promise<ActionResult<{ id: string }>> {
  try {
    const { supabase } = await requireUser();
    const m = manualSchema.parse(input);
    const { data: places } = await supabase.from("places").select("id, name, lat, lng, cities(name)").limit(10000);
    const { findDuplicate } = await import("@/lib/inspiration/matching");
    const dup = findDuplicate(
      { name: m.name, lat: m.lat, lng: m.lng, cityName: m.cityName ?? null },
      ((places ?? []) as unknown as { id: string; name: string; lat: number | null; lng: number | null; cities: { name: string } | null }[]).map((p) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, cityName: p.cities?.name ?? null })),
    );
    const row = check031(
      await supabase
        .from("inspiration_suggestions")
        .insert({ item_id: z.uuid().parse(itemId), name: m.name, category: m.category, city_id: m.cityId, city_name: m.cityName ?? null, country_code: m.countryCode?.toUpperCase() ?? null, lat: m.lat, lng: m.lng, address: m.address ?? null, needs_location: m.lat === null, match_place_id: dup?.id ?? null })
        .select("id")
        .single(),
    ).data!;
    refreshAll();
    return ok({ id: row.id });
  } catch (e) {
    return fail(e);
  }
}
