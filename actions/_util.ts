import "server-only";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import type { ActionResult } from "@/lib/types";

export function ok(): ActionResult<undefined>;
export function ok<T>(data: T): ActionResult<T>;
export function ok<T>(data?: T): ActionResult<T | undefined> {
  return { ok: true, data };
}

export function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input" };
  if (e instanceof Error) return { ok: false, error: e.message };
  if (e && typeof e === "object" && "message" in e) return { ok: false, error: String((e as { message: unknown }).message) };
  return { ok: false, error: "Something went wrong" };
}

/**
 * Throw on Supabase errors so callers can use one try/catch.
 * For selects the data is non-null on success; for writes without `.select()` the result is ignored.
 */
export function must<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  return res.data as NonNullable<T>;
}

/** Like `must`, for `.maybeSingle()` queries where "no row" is a valid answer. */
export function mustMaybe<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** The table, column or function isn't there yet: the SQL file that adds it hasn't been run. */
export function isMissingSchema(error: { code?: string } | null | undefined) {
  return ["PGRST202", "PGRST204", "PGRST205", "42703", "42883", "42P01"].includes(error?.code ?? "");
}

export const MIGRATION_005 = "This needs one more SQL step: run supabase/migrations/005_route_tools.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_006 = "This needs one more SQL step: run supabase/migrations/006_passport_validity_rule.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_007 = "Linking a memory to an itinerary day needs one more SQL step: run supabase/migrations/007_memory_itinerary_day.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_010 = "The Language section needs one more SQL step: run supabase/migrations/010_language.sql in the Supabase SQL editor, then reload.";

export const MIGRATION_013 = "Marking a trip as solo needs one more SQL step: run supabase/migrations/013_trip_travellers.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_014 = "Home and passport are saved. The birth date needs one more SQL step: run supabase/migrations/014_birth_date.sql in the Supabase SQL editor, then save again.";

export const MIGRATION_011 = "This needs one more SQL step: run supabase/migrations/011_dashboard.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_015 = "Archiving needs one more SQL step: run supabase/migrations/015_trip_archive.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_017 = "The trip details for getting here need one more SQL step: run supabase/migrations/017_country_leg.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_018 = "The Payments card needs one more SQL step: run supabase/migrations/018_country_payments.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_021 = "The planner's new stop details need one more SQL step: run supabase/migrations/021_itinerary_planning.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_019 = "The new city details need one more SQL step: run supabase/migrations/019_city_details.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_020 = "The new place details (visit time, tickets, must-see) need one more SQL step: run supabase/migrations/020_place_planning.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_022 = "Saved, without the new booking details (time zones, payment, free cancellation, attachments, notes): run supabase/migrations/022_booking_details.sql in the Supabase SQL editor, then save again.";

export const MIGRATION_024 = "This needs one more SQL step: run supabase/migrations/024_budget.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_027 = "This needs one more SQL step: run supabase/migrations/027_documents.sql in the Supabase SQL editor, then try again.";

export const MIGRATION_026 = "Drafts need one more SQL step: run supabase/migrations/026_memory_drafts.sql in the Supabase SQL editor, then try again.";
export const MIGRATION_028 = "This needs one more SQL step: run supabase/migrations/028_settings.sql in the Supabase SQL editor, then try again.";
export const MIGRATION_029 = "Leaving a memory out of the recap needs one more SQL step: run supabase/migrations/029_recap.sql in the Supabase SQL editor, then try again.";
export const MIGRATION_032 = "The flight log needs one more SQL step: run supabase/migrations/032_flights.sql in the Supabase SQL editor, then try again.";
export const MIGRATION_033 = "Collections need one more SQL step: run supabase/migrations/033_collections.sql in the Supabase SQL editor, then try again.";
export const MIGRATION_034 = "The Food log needs one more SQL step: run supabase/migrations/034_food.sql in the Supabase SQL editor, then try again.";
export const MIGRATION_025 = "This needs one more SQL step: run supabase/migrations/025_memories.sql in the Supabase SQL editor, then try again.";

/** Revalidate the whole app layout (sidebar data, dashboard, lists). */
export function refreshAll() {
  revalidatePath("/", "layout");
}

/** Empty strings from forms become null. */
export function nn<T>(v: T | "" | undefined | null): T | null {
  return v === "" || v === undefined ? null : v;
}
