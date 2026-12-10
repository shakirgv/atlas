/**
 * The medical card (migration 030): free fields I choose to fill in, off until I turn it on, shown only
 * with the PIN vault open. A translation is mine or an AI one I confirmed. Pure: server, browser and tests.
 */
import { z } from "zod";

export const MAX_MEDICAL_FIELDS = 12;
/** Labels offered when adding a field; any other label is fine too. */
export const MEDICAL_SUGGESTIONS = ["Blood type", "Allergies", "Conditions", "Medications", "Doctor's phone", "Emergency note"] as const;

export const medicalFieldSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().trim().min(1, "Add a label").max(60),
  value: z.string().trim().max(500),
});
export type MedicalField = z.infer<typeof medicalFieldSchema>;

export const medicalTranslationSchema = z.object({
  language: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, "Unknown language"),
  fields: z.array(z.object({ id: z.string().min(1).max(40), label: z.string().trim().max(120), value: z.string().trim().max(1000) })).max(MAX_MEDICAL_FIELDS),
  source: z.enum(["mine", "ai"]),
});
export type MedicalTranslation = z.infer<typeof medicalTranslationSchema>;

export const medicalCardSchema = z.object({
  enabled: z.boolean(),
  fields: z.array(medicalFieldSchema).max(MAX_MEDICAL_FIELDS),
});

export type MedicalCard = { enabled: boolean; fields: MedicalField[]; translation: MedicalTranslation | null; updatedAt: string | null };
export const EMPTY_MEDICAL: MedicalCard = { enabled: false, fields: [], translation: null, updatedAt: null };

/** Whatever is stored, read safely. */
export function readMedicalCard(row: { enabled?: boolean | null; fields?: unknown; translation?: unknown; updated_at?: string | null } | null | undefined): MedicalCard {
  if (!row) return EMPTY_MEDICAL;
  const fields = z.array(medicalFieldSchema).max(MAX_MEDICAL_FIELDS).safeParse(row.fields ?? []);
  const translation = medicalTranslationSchema.safeParse(row.translation);
  return { enabled: Boolean(row.enabled), fields: fields.success ? fields.data : [], translation: translation.success ? translation.data : null, updatedAt: row.updated_at ?? null };
}

/** Filled fields only: the empty ones are not shown or printed. */
export const filledFields = (card: Pick<MedicalCard, "fields">) => card.fields.filter((f) => f.value.trim());
