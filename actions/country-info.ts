"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { getCountry } from "@/lib/countries";
import { EMAIL_RE, PHONE_RE, safeUrl } from "@/lib/country-info";
import { fail, isMissingSchema, MIGRATION_018, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

/** Blank means "no override", which falls back to the bundled baseline. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);

const patchSchema = z
  .object({
    emergency_general: text(40),
    emergency_police: text(40),
    emergency_ambulance: text(40),
    emergency_fire: text(40),
    plugs: z.array(z.string().regex(/^[A-O]$/, "Plug types are letters A to O")).max(15).nullable(),
    voltage: text(40),
    frequency: text(40),
    tipping: text(500),
    tap_water: text(500),
    sim_tips: text(1000),
    embassy_name: text(200),
    embassy_phone: text(60).refine((v) => !v || PHONE_RE.test(v), "Use digits, +, spaces and dashes only"),
    embassy_email: text(200).refine((v) => !v || EMAIL_RE.test(v), "Enter an email address"),
    embassy_emergency_phone: text(60).refine((v) => !v || PHONE_RE.test(v), "Use digits, +, spaces and dashes only"),
    embassy_address: text(400),
    embassy_url: text(500).refine((v) => !v || safeUrl(v), "Enter a web address"),
    notes: text(5000),
    payments_cards: text(200),
    payments_networks: text(500),
    payments_cash: text(500),
    payments_atm: text(500),
    payments_cash_currency: text(100),
  })
  .partial()
  .strict();

export type CountryInfoPatch = z.input<typeof patchSchema>;

/** Inline edit on the Essentials tab: only the sent fields change. */
export async function saveCountryInfo(code: string, patch: CountryInfoPatch): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const cca2 = z.string().length(2).parse(code).toUpperCase();
    if (!getCountry(cca2)) throw new Error("Unknown country");
    const fields = patchSchema.parse(patch);
    const res = await supabase.from("country_info_overrides").upsert({ user_id: user.id, country_code: cca2, ...fields }, { onConflict: "user_id,country_code" });
    // Before migration 018 the payment columns don't exist; every other field still saves.
    if (res.error && isMissingSchema(res.error) && Object.keys(fields).some((k) => k.startsWith("payments_"))) throw new Error(MIGRATION_018);
    must(res);
    refreshAll();
    return ok();
  } catch (e) {
    return fail(e);
  }
}
