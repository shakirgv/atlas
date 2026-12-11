import { tr } from "@/lib/i18n";
/**
 * Type-specific document fields kept in documents.details (migration 030). Insurance: the insurer and
 * its 24/7 hotline; the policy number stays in reference_no. Pure: server, browser and tests.
 */
import { z } from "zod";

/** Shown when migration 030 has not been run yet. */
export const migration030 = () => tr("sos.migration030");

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
