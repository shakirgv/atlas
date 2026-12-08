"use client";
import { useEffect, useState, useTransition } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, FlaskConical, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { aiStatus, aiUsageReport, deleteAllConversations, saveAiSettings, testAi, type AiStatus, type UsageReport } from "@/actions/ai";
import { AI_FEATURE_META, AI_FEATURES, AI_MODELS, RETENTION_OPTIONS, type AiFeature } from "@/lib/ai/models";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Progress, Switch } from "@/components/ui/misc";
import { useConfirm } from "@/components/ui/confirm";

const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
const FEATURE_NAMES: Record<string, string> = { ...Object.fromEntries(AI_FEATURES.map((f) => [f, AI_FEATURE_META[f].label])), title: "Chat titles", test: "Key test" };

export function AiSection() {
  const confirm = useConfirm();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [usage, setUsage] = useState<UsageReport | null>(null);
  const [form, setForm] = useState({ monthlyLimit: "", dailyLimit: "", assistantModel: "", extractionModel: "", retention: "forever", features: {} as Record<AiFeature, boolean> });
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();

  const load = async () => {
    const [s, u] = await Promise.all([aiStatus(), aiUsageReport()]);
    if (s.ok) {
      setStatus(s.data);
      const st = s.data.settings;
      if (st) setForm({ monthlyLimit: st.monthlyLimit?.toString() ?? "", dailyLimit: st.dailyLimit?.toString() ?? "", assistantModel: st.assistantModel, extractionModel: st.extractionModel, retention: st.retention, features: st.features });
    }
    if (u.ok) setUsage(u.data);
  };
  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  if (!status) return <p className="text-sm text-muted">Loading…</p>;
  if (status.migrationNeeded) return <p className="text-sm">Run <code>supabase/migrations/009_ai.sql</code> in the Supabase SQL editor, then reload this page.</p>;

  const budget = status.budget;
  const limit = status.settings?.monthlyLimit ?? null;
  const spent = usage?.monthSpent ?? budget?.monthSpent ?? 0;

  const save = () =>
    startSave(async () => {
      const r = await saveAiSettings({ ...form, retention: form.retention as "forever" | "90" | "30" });
      if (!r.ok) return void toast.error(r.error);
      toast.success("AI settings saved");
      void load();
    });

  return (
    <div className="flex flex-col gap-6">
      {/* Status */}
      <div className="flex flex-wrap items-center gap-3">
        {status.keyConfigured ? (
          <span className="flex items-center gap-1.5 text-sm font-medium text-visited"><CheckCircle2 className="size-4" /> API key configured</span>
        ) : (
          <span className="flex items-center gap-1.5 text-sm font-medium text-danger"><XCircle className="size-4" /> API key missing (set ANTHROPIC_API_KEY in Vercel)</span>
        )}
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
        {!limit && <span className="text-xs text-muted">Set a monthly limit to enable AI and the test.</span>}
      </div>

      {/* Limits */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Monthly limit (USD)" htmlFor="ai-month" hint="Required. AI stops at 100% and warns at 80%. Resets on the 1st (UTC).">
          <Input id="ai-month" inputMode="decimal" value={form.monthlyLimit} onChange={(e) => setForm({ ...form, monthlyLimit: e.target.value })} placeholder="e.g. 10" />
        </Field>
        <Field label="Daily limit (USD, optional)" htmlFor="ai-day">
          <Input id="ai-day" inputMode="decimal" value={form.dailyLimit} onChange={(e) => setForm({ ...form, dailyLimit: e.target.value })} placeholder="No daily limit" />
        </Field>
      </div>

      {/* Spend */}
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between text-sm">
          <span>
            This month: <strong>{usd(spent)}</strong>
            {limit ? ` of ${usd(limit)}` : ""}
          </span>
          {usage && <span className="text-muted">Projected by month end: {usd(usage.projection)}</span>}
        </div>
        {limit ? <Progress value={(spent / limit) * 100} color={spent / limit >= 1 ? "var(--danger)" : spent / limit >= 0.8 ? "var(--accent)" : "var(--visited)"} /> : null}
        {usage && usage.byDay.some((d) => d.cost > 0) && (
          <div className="mt-2 grid gap-4 md:grid-cols-[1fr_220px]">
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
                  <span>{FEATURE_NAMES[f.feature] ?? f.feature} <span className="text-muted">· {f.calls}</span></span>
                  <span className="tabular-nums">{usd(f.cost)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Models */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assistant model" htmlFor="ai-am">
          <NativeSelect id="ai-am" value={form.assistantModel} onChange={(e) => setForm({ ...form, assistantModel: e.target.value })}>
            {AI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>{m.label} (${m.price.input}/${m.price.output} per MTok)</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Extraction model" htmlFor="ai-em" hint="Booking parse, receipt scan, chat titles.">
          <NativeSelect id="ai-em" value={form.extractionModel} onChange={(e) => setForm({ ...form, extractionModel: e.target.value })}>
            {AI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>{m.label} (${m.price.input}/${m.price.output} per MTok)</option>
            ))}
          </NativeSelect>
        </Field>
      </div>

      {/* Features */}
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium">Features</p>
        {AI_FEATURES.map((f) => (
          <label key={f} className="flex items-start justify-between gap-4">
            <span>
              <span className="block text-sm">{AI_FEATURE_META[f].label}</span>
              <span className="block text-xs text-muted">{AI_FEATURE_META[f].hint}</span>
            </span>
            <Switch checked={form.features[f] ?? AI_FEATURE_META[f].default} onCheckedChange={(v) => setForm({ ...form, features: { ...form.features, [f]: v } })} aria-label={AI_FEATURE_META[f].label} />
          </label>
        ))}
      </div>

      {/* Retention */}
      <Field label="Conversation retention" htmlFor="ai-ret">
        <NativeSelect id="ai-ret" value={form.retention} onChange={(e) => setForm({ ...form, retention: e.target.value })}>
          {RETENTION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </NativeSelect>
      </Field>

      <div className="flex flex-wrap justify-between gap-2">
        <Button
          variant="ghost"
          className="text-danger hover:bg-danger-soft"
          onClick={async () => {
            if (!(await confirm({ title: "Delete all AI conversations?", description: "Every chat and its cards are deleted. Changes you already applied stay in Atlas. Usage totals are kept.", confirmLabel: "Delete all" }))) return;
            const r = await deleteAllConversations();
            if (!r.ok) return void toast.error(r.error);
            toast.success("All conversations deleted");
          }}
        >
          <Trash2 /> Delete all conversations
        </Button>
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save AI settings"}
        </Button>
      </div>

      {/* Privacy */}
      <div className="rounded-xl bg-surface-2 p-4 text-[13px] leading-relaxed text-muted">
        <p className="mb-1 font-medium text-ink">What the AI can and can&apos;t see</p>
        <p>
          It can read, through tools and only when needed: trips, countries, cities, itinerary, places, bookings (without confirmation numbers or linked documents), expenses and budget, packing list, short memory excerpts,
          weather and exchange rates. It never sees documents (files, numbers or any document field), your vault PIN or passphrase, loyalty numbers, sign-in sessions or share links. Every change it suggests waits for your OK.
        </p>
        <p className="mt-1">
          Messages are sent to Anthropic&apos;s Claude API to answer. Conversations are stored in your Atlas database; server logs hold only ids, token counts and errors. Web search, when on, sends the search query to Anthropic&apos;s
          search tool.
        </p>
      </div>
    </div>
  );
}
