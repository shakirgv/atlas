/**
 * Type-specific document fields kept in documents.details (migration 030). Insurance: the insurer and
 * its 24/7 hotline; the policy number stays in reference_no. Pure: server, browser and tests.
 */
import { z } from "zod";

const text = (max: number) => z.string().trim().max(max).nullish();

export const insuranceDetailsSchema = z.object({
  insurer: text(120),
  hotline: text(40).refine((v) => !v || /^\+?[\d\s\-()]{3,40}$/.test(v), "Use digits, +, spaces and dashes only"),
});
export type InsuranceDetails = z.infer<typeof insuranceDetailsSchema>;

/** Reads whatever is stored; anything broken counts as empty. */
export function insuranceDetails(raw: unknown): InsuranceDetails {
  const parsed = insuranceDetailsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : {};
}

/** Before 030 runs, documents have no `details` column. */
export const MIGRATION_030 = "One more SQL step: run supabase/migrations/030_safety.sql in Supabase to save this.";
