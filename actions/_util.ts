import "server-only";
import { tr } from "@/lib/i18n";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import type { ActionResult } from "@/lib/types";

export function ok(): ActionResult<undefined>;
export function ok<T>(data: T): ActionResult<T>;
export function ok<T>(data?: T): ActionResult<T | undefined> {
  return { ok: true, data };
}

export function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? tr("errors.invalidInput") };
  if (e instanceof Error) return { ok: false, error: e.message };
  if (e && typeof e === "object" && "message" in e) return { ok: false, error: String((e as { message: unknown }).message) };
  return { ok: false, error: tr("common.somethingWrong") };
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

export const MIGRATION_005 = () => tr("errors.sqlStep", { file: "supabase/migrations/005_route_tools.sql" });

export const MIGRATION_006 = () => tr("errors.sqlStep", { file: "supabase/migrations/006_passport_validity_rule.sql" });

export const MIGRATION_007 = () => tr("errors.sqlStepMemoryDay", { file: "supabase/migrations/007_memory_itinerary_day.sql" });

export const MIGRATION_010 = () => tr("errors.sqlStepLanguage", { file: "supabase/migrations/010_language.sql" });

export const MIGRATION_013 = () => tr("errors.sqlStepSolo", { file: "supabase/migrations/013_trip_travellers.sql" });

export const MIGRATION_014 = () => tr("errors.sqlStepBirthDate", { file: "supabase/migrations/014_birth_date.sql" });

export const MIGRATION_011 = () => tr("errors.sqlStep", { file: "supabase/migrations/011_dashboard.sql" });

export const MIGRATION_015 = () => tr("errors.sqlStepArchive", { file: "supabase/migrations/015_trip_archive.sql" });

export const MIGRATION_017 = () => tr("errors.migration017");

export const MIGRATION_018 = () => tr("errors.migration018");

export const MIGRATION_021 = () => tr("itinerary.migration021");

export const MIGRATION_019 = () => tr("errors.sqlStepCityDetails", { file: "supabase/migrations/019_city_details.sql" });

export const MIGRATION_020 = () => tr("errors.sqlStepPlaceDetails", { file: "supabase/migrations/020_place_planning.sql" });

export const MIGRATION_022 = () => tr("bookings.form.needsMigration");

export const MIGRATION_024 = () => tr("errors.sqlStep", { file: "supabase/migrations/024_budget.sql" });

export const MIGRATION_027 = () => tr("errors.migration027");

export const MIGRATION_026 = () => tr("memories.drafts.migration");
export const MIGRATION_028 = () => tr("errors.sqlStep", { file: "supabase/migrations/028_settings.sql" });
export const MIGRATION_029 = () => tr("errors.sqlStepRecap", { file: "supabase/migrations/029_recap.sql" });
export const MIGRATION_032 = () => tr("bookings.flights.errors.migration");
export const MIGRATION_033 = () => tr("collections.migrationError");
export const MIGRATION_034 = () => tr("food.migrationError");
export const MIGRATION_025 = () => tr("errors.sqlStep", { file: "supabase/migrations/025_memories.sql" });

/** Revalidate the whole app layout (sidebar data, dashboard, lists). */
export function refreshAll() {
  revalidatePath("/", "layout");
}

/** Empty strings from forms become null. */
export function nn<T>(v: T | "" | undefined | null): T | null {
  return v === "" || v === undefined ? null : v;
}
