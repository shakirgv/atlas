"use client";
import { useEffect, useState, useTransition } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Bot, FlaskConical, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { aiStatus, aiUsageReport, deleteAllConversations, saveAiSettings, testAi, type AiStatus, type UsageReport } from "@/actions/ai";
import { AI_FEATURE_META, AI_FEATURES, AI_MODELS, DEFAULT_ASSISTANT_MODEL, DEFAULT_EXTRACTION_MODEL, RETENTION_OPTIONS, type AiFeature } from "@/lib/ai/models";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Progress, Switch } from "@/components/ui/misc";
import { useConfirm } from "@/components/ui/confirm";
import { autosave, BlurField, Collapsible, DangerRow, EmptyState, NUMBER_W, SELECT_W, SettingRow, SettingsSection, SettingsSubheading, StatusChip } from "./ui";

const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
const FEATURE_NAMES: Record<string, string> = { ...Object.fromEntries(AI_FEATURES.map((f) => [f, AI_FEATURE_META[f].label])), title: "Chat titles", test: "Key test" };

type Form = { monthlyLimit: string; dailyLimit: string; assistantModel: string; extractionModel: string; retention: "forever" | "90" | "30"; features: Record<AiFeature, boolean> };

/** Settings → AI. Every control saves on its own; limits when you leave the field. */
export function AiSection() {
  const confirm = useConfirm();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [usage, setUsage] = useState<UsageReport | null>(null);
  const [form, setForm] = useState<Form>({ monthlyLimit: "", dailyLimit: "", assistantModel: DEFAULT_ASSISTANT_MODEL, extractionModel: DEFAULT_EXTRACTION_MODEL, retention: "forever", features: Object.fromEntries(AI_FEATURES.map((f) => [f, AI_FEATURE_META[f].default])) as Record<AiFeature, boolean> });
  const [testing, startTest] = useTransition();

  const load = async () => {
    const [s, u] = await Promise.all([aiStatus(), aiUsageReport()]);
    if (s.ok) {
      setStatus(s.data);
      const st = s.data.settings;
      if (st) setForm({ monthlyLimit: st.monthlyLimit?.toString() ?? "", dailyLimit: st.dailyLimit?.toString() ?? "", assistantModel: st.assistantModel, extractionModel: st.extractionModel, retention: st.retention as Form["retention"], features: st.features });
      else setForm((f) => ({ ...f, assistantModel: f.assistantModel || DEFAULT_ASSISTANT_MODEL, extractionModel: f.extractionModel || DEFAULT_EXTRACTION_MODEL }));
    }
    if (u.ok) setUsage(u.data);
  };
  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  if (!status) return <Loader2 className="size-5 animate-spin text-muted" aria-label="Loading" />;

  const budget = status.budget;
  const limit = status.settings?.monthlyLimit ?? null;
  const spent = usage?.monthSpent ?? budget?.monthSpent ?? 0;

  /** Saves the whole row with one change; Undo puts the old form back. */
  const write = (patch: Partial<Form>) => {
    const before = form;
    const next = { ...form, ...patch };
    setForm(next);
    return saveAiSettings(next).then((r) => {
      if (!r.ok) setForm(before);
      else void load();
      return { r, before };
    });
  };
  const change = (patch: Partial<Form>) =>
    void autosave(
      () => write(patch).then((x) => x.r),
      async () => {
        await write(Object.fromEntries(Object.keys(patch).map((k) => [k, form[k as keyof Form]])) as Partial<Form>);
      },
    );
  /** For BlurField: the toast and Undo come from the field. */
  const commit = (patch: Partial<Form>) => write(patch).then((x) => x.r);

  const header = status.migrationNeeded ? null : status.keyConfigured ? <StatusChip tone="ok">API key configured ✓</StatusChip> : <StatusChip tone="danger">API key missing</StatusChip>;

  return (
    <SettingsSection id="ai" icon={Bot} title="AI" description="Atlas AI on the Claude API: your spend limit, models, features and privacy." status={header}>
      {status.migrationNeeded ? (
        <EmptyState>Run supabase/migrations/009_ai.sql in the Supabase SQL editor, then reload this page.</EmptyState>
      ) : (
        <>
          <SettingsSubheading first>Status</SettingsSubheading>
          <SettingRow label="Claude API" hint={status.keyConfigured ? (limit ? "A tiny call to the cheapest model checks the key. It counts toward usage." : "Set a monthly limit to enable AI and the test.") : "Set ANTHROPIC_API_KEY in Vercel. The key is never shown here."}>
            <Button
              variant="secondary"
              size="sm"
              disabled={!status.keyConfigured || testing || !limit}
              onClick={() =>
                startTest(async () => {
                  const r = await testAi();
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(`AI works (${r.data.model}, ${usd(r.data.costUsd)})`);
                  void load();
                })
              }
            >
              <FlaskConical /> {testing ? "Testing…" : "Test"}
            </Button>
          </SettingRow>

          <SettingsSubheading>Limits</SettingsSubheading>
          <SettingRow id="s-ai-limits" label="Monthly limit (USD)" htmlFor="ai-month" hint="Required. AI stops at 100% and warns at 80%. Resets on the 1st (UTC).">
            <BlurField id="ai-month" inputMode="decimal" placeholder="e.g. 10" value={form.monthlyLimit} className={NUMBER_W} validate={(v) => (Number(v) > 0 && Number(v) <= 10000 ? null : "Enter a monthly limit above 0")} onCommit={(v) => commit({ monthlyLimit: v })} />
          </SettingRow>
          <SettingRow label="Daily limit (USD, optional)" htmlFor="ai-day" hint="Leave empty for no daily limit.">
            <BlurField id="ai-day" inputMode="decimal" placeholder="None" value={form.dailyLimit} className={NUMBER_W} validate={(v) => (v === "" || (Number(v) > 0 && (!form.monthlyLimit || Number(v) <= Number(form.monthlyLimit))) ? null : "Above 0 and not above the monthly limit")} onCommit={(v) => commit({ dailyLimit: v })} />
          </SettingRow>
          <SettingRow full label={<>This month: {usd(spent)}{limit ? ` of ${usd(limit)}` : ""}</>} hint={usage ? `Projected by month end: ${usd(usage.projection)}` : undefined}>
            {limit ? <Progress value={(spent / limit) * 100} color={spent / limit >= 1 ? "var(--danger)" : spent / limit >= 0.8 ? "var(--accent)" : "var(--visited)"} /> : null}
            {usage && usage.byDay.some((d) => d.cost > 0) ? (
              <Collapsible id="ai-usage" className="mt-3" title="Usage by day and feature" summary={`${usage.byFeature.length} features used this month`}>
                <div className="grid gap-4 md:grid-cols-[1fr_200px]">
                  <div className="h-40" aria-label="Spend by day">
                    <ResponsiveContainer>
                      <BarChart data={usage.byDay.map((d) => ({ day: Number(d.date.slice(8)), cost: Number(d.cost.toFixed(4)) }))}>
                        <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} />
                        <YAxis tickLine={false} axisLine={false} fontSize={11} width={40} tickFormatter={(v: number) => `$${v}`} />
                        <Tooltip formatter={(v) => usd(Number(v))} labelFormatter={(l) => `Day ${l}`} />
                        <Bar dataKey="cost" fill="var(--accent)" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="flex flex-col gap-1 text-sm">
                    {usage.byFeature.map((f) => (
                      <li key={f.feature} className="flex justify-between gap-2">
                        <span>
                          {FEATURE_NAMES[f.feature] ?? f.feature} <span className="text-muted">· {f.calls}</span>
                        </span>
                        <span className="tabular-nums">{usd(f.cost)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Collapsible>
            ) : null}
          </SettingRow>

          <SettingsSubheading>Models</SettingsSubheading>
          <SettingRow id="s-ai-models" label="Assistant model" htmlFor="ai-am" hint="The chat and its tools.">
            <NativeSelect id="ai-am" value={form.assistantModel} className={SELECT_W} disabled={!limit} onChange={(e) => change({ assistantModel: e.target.value })}>
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} (${m.price.input}/${m.price.output} per MTok)
                </option>
              ))}
            </NativeSelect>
          </SettingRow>
          <SettingRow label="Extraction model" htmlFor="ai-em" hint="Booking parse, receipt scan, chat titles.">
            <NativeSelect id="ai-em" value={form.extractionModel} className={SELECT_W} disabled={!limit} onChange={(e) => change({ extractionModel: e.target.value })}>
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} (${m.price.input}/${m.price.output} per MTok)
                </option>
              ))}
            </NativeSelect>
          </SettingRow>

          <SettingsSubheading>Features</SettingsSubheading>
          <div id="s-ai-features" className="scroll-mt-24">
            {AI_FEATURES.map((f) => (
              <SettingRow key={f} label={AI_FEATURE_META[f].label} hint={AI_FEATURE_META[f].hint}>
                <Switch checked={form.features[f] ?? AI_FEATURE_META[f].default} disabled={!limit} onCheckedChange={(v) => change({ features: { ...form.features, [f]: v } })} aria-label={AI_FEATURE_META[f].label} />
              </SettingRow>
            ))}
            {!limit ? <EmptyState className="mt-2">Set a monthly limit first: the features turn on with it.</EmptyState> : null}
          </div>

          <SettingsSubheading>Privacy</SettingsSubheading>
          <SettingRow full label="What the AI can and can't see">
            <Collapsible id="ai-privacy" title="Read the details" summary="tools only, never documents, PIN or share links">
              <div className="text-[13px] leading-relaxed text-muted">
                <p>
                  It can read, through tools and only when needed: trips, countries, cities, itinerary, places, bookings (without confirmation numbers or linked documents), expenses and budget, packing list, short memory excerpts,
                  weather and exchange rates. It never sees documents (files, numbers or any document field), your vault PIN or passphrase, loyalty numbers, sign-in sessions or share links. Every change it suggests waits for your OK.
                </p>
                <p className="mt-1">
                  Messages are sent to Anthropic&apos;s Claude API to answer. Conversations are stored in your Atlas database; server logs hold only ids, token counts and errors. Web search, when on, sends the search query to Anthropic&apos;s
                  search tool.
                </p>
              </div>
            </Collapsible>
          </SettingRow>

          <SettingsSubheading>Conversations</SettingsSubheading>
          <SettingRow id="s-ai-retention" label="Conversation retention" htmlFor="ai-ret" hint="Older chats are deleted automatically.">
            <NativeSelect id="ai-ret" value={form.retention} className={SELECT_W} disabled={!limit} onChange={(e) => change({ retention: e.target.value as Form["retention"] })}>
              {RETENTION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          </SettingRow>
          <DangerRow label="Delete all conversations" hint="Every chat and its cards. Changes you already applied stay in Atlas; usage totals are kept.">
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft"
              onClick={async () => {
                if (!(await confirm({ title: "Delete all AI conversations?", description: "Every chat and its cards are deleted. Changes you already applied stay in Atlas. Usage totals are kept.", confirmLabel: "Delete all" }))) return;
                const r = await deleteAllConversations();
                if (!r.ok) return void toast.error(r.error);
                toast.success("All conversations deleted");
              }}
            >
              <Trash2 /> Delete all
            </Button>
          </DangerRow>
        </>
      )}
    </SettingsSection>
  );
}
