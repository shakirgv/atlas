"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { fail, isMissingSchema, ok } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";
import type { Json } from "@/lib/database.types";
import { AI_FEATURES, modelInfo } from "@/lib/ai/models";
import { checkBudget, guardAi, hasApiKey, loadAiSettings, type AiSettings } from "@/lib/ai/settings";
import { anthropic, recordUsage, toAiError } from "@/lib/ai/client";
import { periodStarts, projectMonth, type BudgetCheck } from "@/lib/ai/budget";
import { AI_MESSAGES, AiError } from "@/lib/ai/errors";
import { loadChat, type ChatItem } from "@/lib/ai/conversation";

export type AiStatus = {
  keyConfigured: boolean;
  migrationNeeded: boolean;
  settings: AiSettings | null;
  budget: BudgetCheck | null;
};

/** For the UI: key present, schema present, settings and the spend state. Never returns the key. */
export async function aiStatus(): Promise<ActionResult<AiStatus>> {
  try {
    const { supabase } = await requireUser();
    try {
      const settings = await loadAiSettings(supabase);
      return ok({ keyConfigured: hasApiKey(), migrationNeeded: false, settings, budget: await checkBudget(supabase, settings) });
    } catch (e) {
      if (e instanceof AiError && e.code === "migration") return ok({ keyConfigured: hasApiKey(), migrationNeeded: true, settings: null, budget: null });
      throw e;
    }
  } catch (e) {
    return fail(e);
  }
}

const settingsInput = z.object({
  monthlyLimit: z.coerce.number<number | string>().positive({ error: () => tr("errors.server.ai.enterAMonthlyLimitAbove") }).max(10000),
  dailyLimit: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((v) => (v === "" || v == null ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v > 0), { error: () => tr("errors.server.ai.dailyLimitMustBeAbove") }),
  assistantModel: z.string().refine((m) => Boolean(modelInfo(m)), { error: () => tr("errors.server.ai.unknownModel") }),
  extractionModel: z.string().refine((m) => Boolean(modelInfo(m)), { error: () => tr("errors.server.ai.unknownModel") }),
  features: z.record(z.enum(AI_FEATURES), z.boolean()),
  retention: z.enum(["forever", "90", "30"]),
});

export async function saveAiSettings(input: z.input<typeof settingsInput>): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const d = settingsInput.parse(input);
    if (d.dailyLimit && d.dailyLimit > d.monthlyLimit) throw new Error(tr("errors.server.ai.theDailyLimitCanT"));
    const { error } = await supabase.from("ai_settings").upsert({
      user_id: user.id,
      updated_at: new Date().toISOString(),
      monthly_limit_usd: d.monthlyLimit,
      daily_limit_usd: d.dailyLimit,
      assistant_model: d.assistantModel,
      extraction_model: d.extractionModel,
      features: d.features as Json,
      retention: d.retention,
    });
    if (error) throw isMissingSchema(error) ? new Error(AI_MESSAGES.migration) : new Error(error.message);
    await purgeOld(supabase, d.retention);
    return ok();
  } catch (e) {
    return fail(e);
  }
}

/** A minimal call to the cheap model, to check the key works. Counts toward usage like any call. */
export async function testAi(): Promise<ActionResult<{ model: string; costUsd: number }>> {
  try {
    const { supabase } = await requireUser();
    const { settings } = await guardAi(supabase, "test");
    const model = settings.extractionModel;
    const res = await anthropic()
      .beta.messages.create({ model, max_tokens: 200, output_config: { effort: "low" }, messages: [{ role: "user", content: "Reply with the single word: ok" }] })
      .catch((e) => {
        throw toAiError(e);
      });
    const costUsd = await recordUsage(supabase, "test", res, model);
    return ok({ model, costUsd });
  } catch (e) {
    return fail(e);
  }
}

export type UsageReport = {
  monthSpent: number;
  projection: number;
  byDay: { date: string; cost: number }[];
  byFeature: { feature: string; cost: number; calls: number }[];
};

export async function aiUsageReport(): Promise<ActionResult<UsageReport>> {
  try {
    const { supabase } = await requireUser();
    const { month } = periodStarts();
    const { data, error } = await supabase.from("ai_usage").select("created_at, feature, cost_usd").gte("created_at", month).order("created_at");
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const monthSpent = rows.reduce((s, r) => s + Number(r.cost_usd), 0);
    const now = new Date();
    const days = now.getUTCDate();
    const byDay = Array.from({ length: days }, (_, i) => ({ date: `${month.slice(0, 8)}${String(i + 1).padStart(2, "0")}`, cost: 0 }));
    const features = new Map<string, { cost: number; calls: number }>();
    for (const r of rows) {
      const d = byDay[Number(r.created_at.slice(8, 10)) - 1];
      if (d) d.cost += Number(r.cost_usd);
      const f = features.get(r.feature) ?? { cost: 0, calls: 0 };
      f.cost += Number(r.cost_usd);
      f.calls += 1;
      features.set(r.feature, f);
    }
    return ok({ monthSpent, projection: projectMonth(monthSpent, now), byDay, byFeature: [...features.entries()].map(([feature, v]) => ({ feature, ...v })).sort((a, b) => b.cost - a.cost) });
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------
export type ConversationSummary = { id: string; title: string | null; pinned: boolean; updated_at: string; source: string };

async function purgeOld(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], retention: string) {
  if (retention === "forever") return;
  const cutoff = new Date(Date.now() - Number(retention) * 864e5).toISOString();
  await supabase.from("ai_conversations").delete().lt("updated_at", cutoff);
}

export async function listConversations(query?: string): Promise<ActionResult<ConversationSummary[]>> {
  try {
    const { supabase } = await requireUser();
    const settings = await loadAiSettings(supabase);
    await purgeOld(supabase, settings.retention);
    let q = supabase.from("ai_conversations").select("id, title, pinned, updated_at, source").neq("source", "practice").order("pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(200);
    const s = z.string().max(80).optional().parse(query)?.trim();
    if (s) q = q.ilike("title", `%${s.replace(/[%_]/g, "")}%`);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return ok(data ?? []);
  } catch (e) {
    return fail(e);
  }
}

export async function loadConversation(id: string): Promise<ActionResult<ChatItem[]>> {
  try {
    const { supabase } = await requireUser();
    return ok(await loadChat(supabase, z.uuid().parse(id)));
  } catch (e) {
    return fail(e);
  }
}

export async function updateConversation(id: string, patch: { title?: string; pinned?: boolean }): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const d = z.object({ title: z.string().trim().min(1).max(80).optional(), pinned: z.boolean().optional() }).parse(patch);
    const { error } = await supabase.from("ai_conversations").update(d).eq("id", z.uuid().parse(id));
    if (error) throw new Error(error.message);
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteConversation(id: string): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("ai_conversations").delete().eq("id", z.uuid().parse(id));
    if (error) throw new Error(error.message);
    return ok();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteAllConversations(): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("ai_conversations").delete().eq("user_id", user.id);
    if (error) throw new Error(error.message);
    return ok();
  } catch (e) {
    return fail(e);
  }
}

