"use server";
import { tr } from "@/lib/i18n";
import { cookies } from "next/headers";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { cleanupEntityPhotos, removeFiles } from "@/lib/storage";
import { logActivity } from "@/lib/server/activity";
import { spendRecoveryCode } from "@/lib/server/mfa-recovery";
import { looksLikeRecoveryCode } from "@/lib/recovery-codes";
import type { ServerSupabase } from "@/lib/supabase/server";
import { fail, must, ok, refreshAll } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

export type DataCounts = { trips: number; countries: number; cities: number; places: number; expenses: number; memories: number; documents: number; photos: number; bookings: number };

async function count(supabase: ServerSupabase, table: "trips" | "trip_countries" | "cities" | "places" | "expenses" | "memories" | "documents" | "photos" | "bookings", filter?: { col: string; ids: string[] } | { sample: true }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the filter columns differ per table
  let q = supabase.from(table).select("id", { count: "exact", head: true }) as any;
  if (filter && "sample" in filter) q = q.eq("is_sample", true);
  else if (filter) {
    if (!filter.ids.length) return 0;
    q = q.in(filter.col, filter.ids);
  }
  const { count: n } = await q;
  return n ?? 0;
}

/** How much there is, for the Danger zone's explanation. */
export async function dataCounts(): Promise<ActionResult<DataCounts>> {
  try {
    const { supabase } = await requireUser();
    const [trips, countries, cities, places, expenses, memories, documents, photos, bookings] = await Promise.all(
      (["trips", "trip_countries", "cities", "places", "expenses", "memories", "documents", "photos", "bookings"] as const).map((t) => count(supabase, t)),
    );
    return ok({ trips, countries, cities, places, expenses, memories, documents, photos, bookings });
  } catch (e) {
    return fail(e);
  }
}

/** What "Delete sample data" would remove. */
export async function sampleCounts(): Promise<ActionResult<Pick<DataCounts, "trips" | "countries" | "cities" | "places" | "expenses" | "memories" | "documents">>> {
  try {
    const { supabase } = await requireUser();
    const ids = must(await supabase.from("trips").select("id").eq("is_sample", true)).map((t) => t.id);
    const tcs = ids.length ? must(await supabase.from("trip_countries").select("id").in("trip_id", ids)).map((x) => x.id) : [];
    const cityIds = tcs.length ? must(await supabase.from("cities").select("id").in("trip_country_id", tcs)).map((x) => x.id) : [];
    const [places, expenses, memories, documents] = await Promise.all([
      count(supabase, "places", { col: "city_id", ids: cityIds }),
      count(supabase, "expenses", { col: "trip_id", ids }),
      count(supabase, "memories", { col: "trip_id", ids }),
      count(supabase, "documents", { sample: true }),
    ]);
    return ok({ trips: ids.length, countries: tcs.length, cities: cityIds.length, places, expenses, memories, documents });
  } catch (e) {
    return fail(e);
  }
}

const reauthSchema = z.object({ password: z.string().min(1, { error: () => tr("errors.server.dataAdmin.enterYourPassword") }).max(200), code: z.string().trim().max(40).default("") });

/**
 * Re-authentication for destructive actions, checked here on the server: the password on a throwaway
 * client (its session is closed right away), then, when two-factor is on, a current authenticator code
 * or an unused recovery code.
 */
async function reauthenticate(supabase: ServerSupabase, user: { id: string; email?: string }, input: z.input<typeof reauthSchema>) {
  const { password, code } = reauthSchema.parse(input);
  if (!user.email) throw new Error(tr("errors.server.dataAdmin.thisAccountHasNoEmail"));
  const plain = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await plain.auth.signInWithPassword({ email: user.email, password });
  if (error) throw new Error(tr("errors.server.dataAdmin.thatPasswordIsnTRight"));
  await plain.auth.signOut().catch(() => {});

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp[0];
  if (!factor) return;
  if (!code) throw new Error(tr("errors.server.dataAdmin.enterACodeFromYour"));
  if (looksLikeRecoveryCode(code)) {
    if (!(await spendRecoveryCode(user.id, code))) throw new Error(tr("errors.server.dataAdmin.thatRecoveryCodeIsnT"));
    return;
  }
  const { error: mfaError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.replace(/\s/g, "") });
  if (mfaError) throw new Error(tr("errors.server.dataAdmin.thatAuthenticatorCodeIsnT"));
}

/** Children before parents, so foreign keys never block a delete. */
const ALL_TABLES = [
  "ai_messages", "ai_proposals", "ai_conversations", "ai_usage", "ai_settings",
  "srs_reviews", "srs_cards", "phrases", "languages", "language_settings",
  "document_events", "emergency_links", "booking_documents", "shares", "memory_prompt_skips", "duplicate_dismissals",
  "country_reviews", "date_shifts", "cash_transactions", "itinerary_items", "itinerary_days",
  "packing_items", "packing_bags", "packing_templates", "bookings", "expenses", "cash_wallets", "memories", "photos",
  "places", "cities", "entry_requirements", "country_info_overrides", "trip_countries", "documents", "trips",
  "vault_secrets", "settings", "activity_events",
] as const;

/**
 * "Delete all my data": every row and file of this account, then every session is signed out. The
 * account itself (email, password, authenticator) stays, so you can sign in to an empty Atlas.
 */
export async function deleteAllData(input: { password: string; code?: string; confirm: string }): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    if (input.confirm !== "DELETE") throw new Error(tr("errors.server.dataAdmin.typeDeleteToConfirm"));
    await reauthenticate(supabase, user, input);

    const { data: files } = await supabase.rpc("atlas_storage_files");
    for (const bucket of ["photos", "documents"] as const) {
      await removeFiles(supabase, bucket, (files ?? []).filter((f) => f.bucket === bucket).map((f) => f.name));
    }
    let left: string[] = [...ALL_TABLES];
    for (let pass = 0; pass < 3 && left.length; pass++) {
      const failed: string[] = [];
      for (const table of left) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- one delete per table of a fixed list
        const { error } = await (supabase.from(table as any) as any).delete().eq("user_id", user.id);
        if (error && error.code !== "42P01" && error.code !== "PGRST205") failed.push(table);
      }
      left = failed;
    }
    if (left.length) throw new Error(tr("errors.server.dataAdmin.someDataCouldnTBe", { tables: left.join(", ") }));
    await supabase.rpc("atlas_vault_lock").then(
      () => null,
      () => null,
    );
    const store = await cookies();
    for (const c of store.getAll()) if (c.name.startsWith("atlas_")) store.delete(c.name);
    await supabase.auth.signOut({ scope: "global" });
    return ok();
  } catch (e) {
    return fail(e);
  }
}

const KINDS = ["memories", "expenses", "documents"] as const;
export type DeleteKind = (typeof KINDS)[number];

/** The smaller deletes: every memory, every expense or every document, with their photos and files. */
export async function deleteAllOfKind(kind: DeleteKind, input: { password: string; code?: string }): Promise<ActionResult<{ count: number }>> {
  try {
    const { supabase, user } = await requireUser();
    const k = z.enum(KINDS).parse(kind);
    await reauthenticate(supabase, user, input);
    let n = 0;
    if (k === "memories") {
      const ids = must(await supabase.from("memories").select("id")).map((m) => m.id);
      if (ids.length) {
        await supabase.from("shares").delete().in("target_id", ids);
        await cleanupEntityPhotos(supabase, ids);
        must(await supabase.from("memories").delete().in("id", ids));
      }
      n = ids.length;
    } else if (k === "expenses") {
      const ids = must(await supabase.from("expenses").select("id")).map((m) => m.id);
      if (ids.length) {
        await cleanupEntityPhotos(supabase, ids);
        must(await supabase.from("expenses").delete().in("id", ids));
      }
      n = ids.length;
    } else {
      const docs = must(await supabase.from("documents").select("id, file_path"));
      if (docs.length) {
        await supabase.from("booking_documents").delete().in("document_id", docs.map((d) => d.id));
        await removeFiles(supabase, "documents", docs.map((d) => d.file_path));
        must(await supabase.from("documents").delete().in("id", docs.map((d) => d.id)));
      }
      n = docs.length;
    }
    await logActivity(supabase, user.id, { category: "data", action: `Deleted all ${k}`, detail: `${n} ${k}` });
    refreshAll();
    return ok({ count: n });
  } catch (e) {
    return fail(e);
  }
}
