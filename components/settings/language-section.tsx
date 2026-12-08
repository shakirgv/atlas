"use client";
import { useEffect, useState, useTransition } from "react";
import { BellRing, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { languageSettingsState, saveLanguageSettings, setLanguageAi, updateLanguage, type LanguageSettingsState } from "@/actions/language";
import { CARD_DIRECTIONS, DIRECTION_LABEL } from "@/lib/language/catalog";
import type { LanguageSettings } from "@/lib/language/types";
import { RATE_KEY, VOICE_KEY, useSpeech } from "@/lib/language/speech";
import { countRecordings, deleteAllRecordings } from "@/lib/language/recordings";
import { setStoredValue, useStoredValue } from "@/lib/language/use-device";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";
import { useConfirm } from "@/components/ui/confirm";

function VoiceRow({ code, name, voiceUri }: { code: string; name: string; voiceUri: string | null }) {
  const uri = useStoredValue(VOICE_KEY(code)) ?? voiceUri;
  const s = useSpeech(code, { voiceUri: uri });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-28 shrink-0">{name}</span>
      {s.available === false ? (
        <span className="text-xs text-muted">{s.hint}</span>
      ) : (
        <NativeSelect
          value={s.voice?.voiceURI ?? ""}
          onChange={(e) => {
            setStoredValue(VOICE_KEY(code), e.target.value);
            void updateLanguage(code, { voice_uri: e.target.value });
          }}
          className="h-8 w-auto max-w-[280px] text-sm"
          aria-label={`${name} voice`}
        >
          {s.voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name}
            </option>
          ))}
        </NativeSelect>
      )}
    </div>
  );
}

export function LanguageSection() {
  const confirm = useConfirm();
  const [state, setState] = useState<LanguageSettingsState | null>(null);
  const [form, setForm] = useState<LanguageSettings | null>(null);
  const [recordings, setRecordings] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [askedPerm, setAskedPerm] = useState<NotificationPermission | null>(null);

  useEffect(() => {
    languageSettingsState().then((r) => {
      if (!r.ok) return void toast.error(r.error);
      setState(r.data);
      const rate = Number(localStorage.getItem(RATE_KEY));
      setForm({ ...r.data.settings, tts_rate: rate >= 0.6 && rate <= 1.2 ? rate : r.data.settings.tts_rate });
    });
    countRecordings().then(setRecordings, () => setRecordings(null));
  }, []);

  if (!state || !form) return <Loader2 className="size-5 animate-spin text-muted" aria-label="Loading" />;
  // Rendered only after the async load above, so server and client markup agree.
  const notifyPerm = askedPerm ?? (typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  if (state.migrationNeeded) return <p className="text-sm text-muted">Run supabase/migrations/010_language.sql in the Supabase SQL editor to turn on the Language section.</p>;

  const set = <K extends keyof LanguageSettings>(k: K, v: LanguageSettings[K]) => setForm({ ...form, [k]: v });
  const save = () =>
    start(async () => {
      setStoredValue(RATE_KEY, String(form.tts_rate));
      if (form.reminder_on && typeof Notification !== "undefined" && Notification.permission === "default") setAskedPerm(await Notification.requestPermission());
      const r = await saveLanguageSettings(form);
      if (r.ok) toast.success("Language settings saved");
      else toast.error(r.error);
    });

  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Default card directions</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {CARD_DIRECTIONS.map((d) => (
            <label key={d} className="flex items-center gap-2">
              <input type="checkbox" className="accent-[var(--accent)]" checked={form.directions.includes(d)} onChange={(e) => set("directions", e.target.checked ? [...form.directions, d] : form.directions.filter((x) => x !== d))} />
              {DIRECTION_LABEL[d]}
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={form.typing} onCheckedChange={(v) => set("typing", v)} aria-label="Typing mode by default" /> Typing mode by default
        </label>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="New cards per day">
          <Input type="number" min={0} max={200} value={form.new_per_day} onChange={(e) => set("new_per_day", Math.max(0, Math.min(200, Number(e.target.value) || 0)))} />
        </Field>
        <Field label="Daily goal (minutes)">
          <Input type="number" min={1} max={240} value={form.goal_minutes} onChange={(e) => set("goal_minutes", Math.max(1, Math.min(240, Number(e.target.value) || 1)))} />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 flex items-center gap-2 text-sm font-medium">
          <BellRing className="size-4" /> Practice reminder
        </legend>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={form.reminder_on} onCheckedChange={(v) => set("reminder_on", v)} aria-label="Daily practice reminder" /> Remind me daily, only when cards are due
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Time">
            <Input type="time" value={form.reminder_time} onChange={(e) => set("reminder_time", e.target.value || "20:00")} />
          </Field>
          <Field label="Quiet hours from">
            <Input type="time" value={form.quiet_start ?? ""} onChange={(e) => set("quiet_start", e.target.value || null)} />
          </Field>
          <Field label="Quiet hours until">
            <Input type="time" value={form.quiet_end ?? ""} onChange={(e) => set("quiet_end", e.target.value || null)} />
          </Field>
        </div>
        <p className="text-xs text-muted">
          Shown by this device while Atlas is open or installed and running in the background{notifyPerm === "denied" ? ". Notifications are blocked for Atlas in this browser; allow them in the site settings." : notifyPerm === "unsupported" ? ". This browser doesn't support notifications." : "."}
        </p>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Speech</legend>
        <label className="flex items-center gap-3 text-sm">
          Speed
          <input type="range" min={0.6} max={1.2} step={0.05} value={form.tts_rate} onChange={(e) => set("tts_rate", Number(e.target.value))} className="accent-[var(--accent)]" aria-label="Speech speed" />
          <span className="tabular-nums">{form.tts_rate.toFixed(2)}×</span>
        </label>
        {state.languages.map((l) => (
          <VoiceRow key={l.code} code={l.code} name={l.name} voiceUri={l.voice_uri} />
        ))}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={form.show_translit} onCheckedChange={(v) => set("show_translit", v)} aria-label="Show transliteration by default" /> Show transliteration by default
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={save} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Save
        </Button>
        <Button
          variant="secondary"
          disabled={!recordings}
          onClick={async () => {
            if (!(await confirm({ title: "Delete my recordings?", description: "Removes every recording of your voice from this device. They were never uploaded.", confirmLabel: "Delete", destructive: true }))) return;
            await deleteAllRecordings();
            setRecordings(0);
            toast.success("Recordings deleted from this device");
          }}
        >
          <Trash2 /> Delete my recordings{recordings ? ` (${recordings})` : ""}
        </Button>
      </div>

      <label className="flex items-center justify-between gap-3 border-t border-border pt-4 text-sm">
        <span>
          <span className="block">Language AI</span>
          <span className="block text-xs text-muted">{state.languageAi === null ? "Set up AI in the AI section first." : "Translate & add, starter packs and conversation practice. Same switch as in the AI section."}</span>
        </span>
        <Switch
          checked={state.languageAi ?? false}
          disabled={state.languageAi === null}
          aria-label="Language AI"
          onCheckedChange={async (v) => {
            const r = await setLanguageAi(v);
            if (!r.ok) return void toast.error(r.error);
            setState({ ...state, languageAi: v });
          }}
        />
      </label>
    </div>
  );
}
