import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { insuranceDetails } from "@/lib/document-details";
import { readMedicalCard } from "@/lib/medical";
import type { SosPrivate } from "@/lib/sos";
import { getVaultState } from "@/lib/vault";

/**
 * Insurance policies and the medical card, only while the PIN vault is open. Without a PIN they are
 * not shown at all: a PIN is what keeps them private on a shared or lost phone.
 */
export async function loadSosPrivate(db: ServerSupabase): Promise<SosPrivate> {
  const vault = await getVaultState();
  if (!vault.hasPin) return { state: "no_pin" };
  if (!vault.unlocked) return { state: "locked", pinLength: vault.pinLength, lockedUntil: vault.lockedUntil };
  const [docs, card] = await Promise.all([db.from("documents").select("*").eq("type", "insurance").order("created_at", { ascending: false }), db.from("medical_cards").select("*").maybeSingle()]);
  const insurance = (docs.data ?? [])
    .filter((d) => !d.archived_at && !d.replaced_by && !d.is_sample)
    .map((d) => {
      const x = insuranceDetails((d as { details?: unknown }).details);
      return { id: d.id, title: d.title, insurer: x.insurer ?? null, hotline: x.hotline ?? null, policyNo: d.reference_no, tripId: d.trip_id, tripCountryId: d.trip_country_id, from: d.issue_date, to: d.expiry_date };
    });
  return { state: "open", insurance, medical: readMedicalCard(card.data), migrationNeeded: Boolean(card.error), generatedAt: new Date().toISOString() };
}
