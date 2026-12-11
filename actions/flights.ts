"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { parseCsvRecords } from "@/lib/csv";
import { flightExtrasSchema, flightsFromCsv, manualFlightRow, manualFlightSchema, skipDuplicates, type CsvMapping, type FlightExtras, type ManualFlightInput } from "@/lib/flights";
import { serverFlightLookups } from "@/lib/server/flights";
import { fail, isMissingSchema, MIGRATION_032, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

const explain = (e: unknown) => (e && typeof e === "object" && "code" in e && isMissingSchema(e as { code?: string }) ? MIGRATION_032() : null);

async function guard<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    const m = explain(e);
    return m ? { ok: false, error: m } : fail(e);
  }
}

/** Throws the Supabase error as is, so a missing table can be told apart. */
function check<T>(res: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (res.error) throw res.error;
  return res.data as NonNullable<T>;
}

/** What only the log has (aircraft, seat position, cabin, reason, notes), for any flight, booked or not. */
export async function saveFlightExtras(id: string, input: FlightExtras): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const extras = flightExtrasSchema.parse(input);
    check(await supabase.from("flights").update({ ...extras, updated_at: new Date().toISOString() }).eq("id", z.uuid().parse(id)).select("id").single());
    refreshAll();
    return ok();
  });
}

/** Adds or edits a flight without a booking. A booked flight is edited through its booking. */
export async function saveManualFlight(id: string | null, input: ManualFlightInput): Promise<ActionResult<{ id: string }>> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const row = manualFlightRow(manualFlightSchema.parse(input));
    if (!row.from_code && !row.from_city) throw new Error(tr("errors.server.flights.pickTheAirportYouFlew"));
    if (!row.to_code && !row.to_city) throw new Error(tr("errors.server.flights.pickTheAirportYouFlew2"));
    if (id) {
      const cur = check(await supabase.from("flights").select("booking_id").eq("id", z.uuid().parse(id)).single());
      if (cur.booking_id) throw new Error(tr("errors.server.flights.thisFlightComesFromA"));
      check(await supabase.from("flights").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id).select("id").single());
      refreshAll();
      return ok({ id });
    }
    const res = check(await supabase.from("flights").insert(row).select("id").single());
    refreshAll();
    return ok({ id: res.id });
  });
}

/** Deletes a flight I added by hand or imported. A booked flight goes when its booking is deleted. */
export async function deleteFlight(id: string): Promise<ActionResult> {
  return guard(async () => {
    const { supabase } = await requireUser();
    const cur = check(await supabase.from("flights").select("booking_id").eq("id", z.uuid().parse(id)).single());
    if (cur.booking_id) throw new Error(tr("errors.server.flights.thisFlightComesFromA2"));
    check(await supabase.from("flights").delete().eq("id", id).select("id"));
    refreshAll();
    return ok();
  });
}

const mappingSchema = z.record(z.string(), z.number().int().min(0).max(200));

/**
 * Imports a CSV: the same parse the preview showed, run again here against the stored log, so a duplicate
 * (same date and flight number, or same date and route) is skipped even if it was added meanwhile.
 */
export async function importFlightsCsv(text: string, mapping: CsvMapping): Promise<ActionResult<{ added: number; skipped: number; errors: number }>> {
  return guard(async () => {
    const { supabase } = await requireUser();
    if (text.length > 2_000_000) throw new Error(tr("errors.server.flights.theFileIsTooLarge"));
    const records = parseCsvRecords(text);
    const parsed = flightsFromCsv(records.slice(1), mappingSchema.parse(mapping) as CsvMapping, serverFlightLookups);
    const existing = check(await supabase.from("flights").select("date, flight_number, from_code, to_code, from_city, to_city"));
    const { fresh, duplicates } = skipDuplicates(parsed.flights, existing);
    if (fresh.length > 2000) throw new Error(tr("errors.server.flights.atMost2000Flights"));
    if (fresh.length) check(await supabase.from("flights").insert(fresh.map(({ line: _line, ...f }) => f)).select("id"));
    refreshAll();
    return ok({ added: fresh.length, skipped: duplicates.length, errors: parsed.errors.length });
  });
}

export type FlightMemory = { id: string; title: string | null; date: string; tripId: string };

/** Memories from the days of a flight (departure and arrival), for its detail. */
export async function flightDayMemories(dates: string[]): Promise<ActionResult<FlightMemory[]>> {
  try {
    const { supabase } = await requireUser();
    const days = z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(4).parse(dates);
    if (!days.length) return ok([]);
    const res = await supabase.from("memories").select("*").in("date", days).order("date");
    const rows = (res.data ?? []) as { id: string; title: string | null; date: string; trip_id: string; is_draft?: boolean }[];
    return ok(rows.filter((m) => !m.is_draft).map((m) => ({ id: m.id, title: m.title, date: m.date, tripId: m.trip_id })));
  } catch (e) {
    return fail(e);
  }
}
