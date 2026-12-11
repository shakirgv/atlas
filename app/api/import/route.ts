import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { apiError, apiUser } from "@/lib/server/api";
import { fillMissingTimezones } from "@/lib/server/backfill";
import { logActivity } from "@/lib/server/activity";
import { bump, emptySummary, IMPORT_MODES, MATCH_KEYS, summarize, type ImportMode } from "@/lib/import-match";

type Row = Record<string, unknown> & { id?: string };

const rows = z.array(z.record(z.string(), z.unknown())).default([]);
const fileSchema = z.object({
  version: z.number().optional(),
  trips: rows,
  trip_countries: rows,
  cities: rows,
  places: rows,
  itinerary_days: rows,
  itinerary_items: rows,
  expenses: rows,
  memories: rows,
  documents: rows,
  bookings: rows,
  packing_items: rows,
  packing_templates: rows,
  country_reviews: rows,
});

const STRIP = ["id", "user_id", "created_at"];
/** Tables whose rows can be recognised, and the columns read to recognise them. */
const EXISTING: Record<string, string> = {
  trips: "id, title, start_date",
  trip_countries: "id, trip_id, country_code",
  cities: "id, trip_country_id, name",
  places: "id, city_id, name",
  expenses: "id, trip_id, date, amount, currency, title",
  memories: "id, trip_id, date, title",
  bookings: "id, trip_id, type, title, start_at",
  documents: "id, type, title, expiry_date",
};

/**
 * POST /api/import?mode=skip|merge|copy[&dry=1] — import a JSON export.
 * - skip: a trip you already have (same title and start date) is left out, with everything in it.
 * - merge: matching rows are reused and only what's missing is added.
 * - copy: everything is added as new; matching trips get " (copy)".
 * dry=1 changes nothing and returns what would happen. Ids are always remapped; nothing is overwritten.
 */
export async function POST(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  const { supabase, user } = auth;
  try {
    const params = new URL(req.url).searchParams;
    const mode = (IMPORT_MODES as string[]).includes(params.get("mode") ?? "") ? (params.get("mode") as ImportMode) : "copy";
    const dry = params.get("dry") === "1";
    const text = await req.text();
    if (text.length > 20 * 1024 * 1024) throw new Error(tr("errors.fileTooLargeImport"));
    const data = fileSchema.parse(JSON.parse(text));
    const map = new Map<string, string>();
    const remap = (v: unknown) => (typeof v === "string" ? (map.get(v) ?? null) : null);
    const summary = emptySummary();

    // What I already have, keyed the same way as the file's rows.
    const known = new Map<string, Map<string, string>>();
    for (const [table, cols] of Object.entries(EXISTING)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fixed list of tables
      const { data: have } = await (supabase.from(table as any) as any).select(cols);
      const keyed = new Map<string, string>();
      for (const r of (have ?? []) as Row[]) {
        const k = MATCH_KEYS[table]!(r);
        if (k) keyed.set(k, String(r.id));
      }
      known.set(table, keyed);
    }
    // In a dry run ids are invented, so children of new rows still count as new.
    let fake = 0;
    /** Old parent ids whose row was matched (not inserted) in merge mode. */
    const matchedParents = new Set<string>();

    const insert = async (table: string, list: Row[], fks: Record<string, boolean>, extra?: (r: Row) => Row) => {
      for (const r of list) {
        const clean: Row = {};
        for (const [k, v] of Object.entries(r)) if (!STRIP.includes(k)) clean[k] = v;
        clean.cover_path = clean.cover_path === undefined ? undefined : null;
        if ("file_path" in clean) clean.file_path = null;
        let skip = false;
        for (const [fk, required] of Object.entries(fks)) {
          const id = remap(r[fk]);
          if (!id && required) skip = true;
          clean[fk] = id;
        }
        if (skip) {
          bump(summary.skipped, table);
          continue;
        }
        const keyOf = MATCH_KEYS[table];
        const existing = keyOf && mode !== "copy" ? known.get(table)?.get(keyOf(clean) ?? "\u0000") : undefined;
        if (existing) {
          bump(summary.matched, table);
          if (table === "trips") summary.matchedTrips.push(String(clean.title ?? ""));
          if (mode === "skip") {
            bump(summary.skipped, table);
            continue;
          }
          // merge: reuse what I have, so children attach to it.
          if (r.id) {
            map.set(String(r.id), existing);
            matchedParents.add(String(r.id));
          }
          continue;
        }
        // merge: rows that can't be recognised are only added under a parent that is itself new.
        if (mode === "merge" && !keyOf && Object.keys(fks).some((fk) => matchedParents.has(String(r[fk])))) {
          bump(summary.skipped, table);
          continue;
        }
        if (mode === "copy" && table === "trips" && keyOf && known.get(table)?.has(keyOf(clean) ?? "\u0000")) clean.title = `${String(clean.title)} (copy)`;
        const row = extra ? extra(clean) : clean;
        Object.keys(row).forEach((k) => row[k] === undefined && delete row[k]);
        let id: string;
        if (dry) id = `dry-${++fake}`;
        else {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic table insert from a validated export file
          const { data: ins, error } = await (supabase.from(table as any) as any).insert(row).select("id").single();
          if (error) throw new Error(`${table}: ${error.message}`);
          id = (ins as { id: string }).id;
        }
        if (r.id) map.set(String(r.id), id);
        bump(summary.added, table);
      }
    };

    await insert("trips", data.trips, {}, (r) => ({ ...r, is_sample: false }));
    await insert("trip_countries", data.trip_countries, { trip_id: true });
    await insert("cities", data.cities, { trip_country_id: true });
    await insert("places", data.places, { city_id: true });
    await insert("itinerary_days", data.itinerary_days, { trip_country_id: true, city_id: false });
    await insert("itinerary_items", data.itinerary_items, { day_id: true, place_id: false });
    await insert("expenses", data.expenses, { trip_id: true, trip_country_id: false, city_id: false, wallet_id: false });
    await insert("memories", data.memories, { trip_id: true, trip_country_id: false, city_id: false, place_id: false });
    await insert("documents", data.documents, { trip_id: false, trip_country_id: false }, (r) => ({ ...r, is_sample: false, file_name: null, mime_type: null, size_bytes: null }));
    try {
      await insert("bookings", data.bookings, { trip_id: true, trip_country_id: false, city_id: false, document_id: false });
      await insert("packing_items", data.packing_items, { trip_id: true });
      if (mode === "copy") await insert("packing_templates", data.packing_templates, {});
    } catch (e) {
      if (!dry) throw e;
    }
    try {
      await insert("country_reviews", data.country_reviews, { trip_country_id: true });
    } catch {
      // Closing notes need 005_route_tools.sql.
    }
    if (dry) return NextResponse.json({ ok: true, dry: true, mode, summary, text: { added: summarize(summary.added), matched: summarize(summary.matched) } });

    // A file exported before time zones existed has cities without one.
    await fillMissingTimezones(supabase).catch(() => 0);
    const added = summarize(summary.added) || "nothing new";
    await logActivity(supabase, user.id, { category: "data", action: "Imported a backup", detail: `${mode === "skip" ? "Skip existing" : mode === "merge" ? "Merge" : "Add as copy"}: ${added}` });
    revalidatePath("/", "layout");
    // Older clients read counts.trips / countries / expenses.
    const counts = { trips: summary.added.trips ?? 0, countries: summary.added.trip_countries ?? 0, expenses: summary.added.expenses ?? 0 };
    return NextResponse.json({ ok: true, mode, summary, counts, text: { added, matched: summarize(summary.matched) } });
  } catch (e) {
    return apiError(e instanceof SyntaxError ? new Error(tr("errors.notValidJson")) : e);
  }
}
