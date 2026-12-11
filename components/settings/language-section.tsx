"use client";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Languages, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { languageSettingsState, saveLanguageSettings, updateLanguage, type LanguageSettingsState } from "@/actions/language";
import { CARD_DIRECTIONS, DIRECTION_LABEL, LANGUAGE_CATALOG, languageName } from "@/lib/language/catalog";
import type { LanguageSettings } from "@/lib/language/types";
import { isWindows, pickVoice, RATE_KEY, useVoices, VOICE_KEY, voicesFor } from "@/lib/language/speech";
import { countRecordings, deleteAllRecordings } from "@/lib/language/recordings";
import { setStoredValue, useStoredValue } from "@/lib/language/use-device";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Checkbox, Switch } from "@/components/ui/misc";
import { useConfirm } from "@/components/ui/confirm";
import { autosave, BlurField, Collapsible, DangerRow, EmptyState, SettingRow, SettingsSection, SettingsSubheading, StatusChip } from "./ui";

function VoiceRow({ code, saved, voiceUri, voices }: { code: string; saved: boolean; voiceUri: string | null; voices: SpeechSynthesisVoice[] }) {
  const t = useTranslations();
  const uri = useStoredValue(VOICE_KEY(code)) ?? voiceUri;
  const list = voicesFor(voices, code);
  const voice = pickVoice(voices, code, uri);
  const name = languageName(code);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
      <span>{name}</span>
      {list.length ? (
        <NativeSelect
          value={voice?.voiceURI ?? ""}
          onChange={(e) => {
            setStoredValue(VOICE_KEY(code), e.target.value);
            // Languages added on the Language page keep their voice on every device.
            if (saved) void autosave(() => updateLanguage(code, { voice_uri: e.target.value }));
            else toast.success(t("settings.saved"), { duration: 1800 });
          }}
          className="w-full max-w-[280px]"
          aria-label={t("settings.language.voiceNamed", { language: name })}
        >
          {list.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name}
            </option>
          ))}
        </NativeSelect>
      ) : (
        <span className="text-xs text-muted">{t("settings.languageFields.noVoice")}</span>
      )}
    </li>
  );
}

/** Settings → Language. Every control saves on change; the practice reminder lives in Notifications. */
export function LanguageSection({ tripLanguages }: { tripLanguages: string[] }) {
  const t = useTranslations();
  const confirm = useConfirm();
  const voices = useVoices();
  const [state, setState] = useState<LanguageSettingsState | null>(null);
  const [form, setForm] = useState<LanguageSettings | null>(null);
  const [recordings, setRecordings] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [help, setHelp] = useState(false);
  const rateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    languageSettingsState().then((r) => {
      if (!r.ok) return void toast.error(r.error);
      setState(r.data);
      const rate = Number(localStorage.getItem(RATE_KEY));
      setForm({ ...r.data.settings, tts_rate: rate >= 0.6 && rate <= 1.2 ? rate : r.data.settings.tts_rate });
    });
    countRecordings().then(setRecordings, () => setRecordings(null));
  }, []);

  const added = useMemo(() => new Set((state?.languages ?? []).map((l) => l.code)), [state]);
  const mine = useMemo(() => [...new Set([...(state?.languages ?? []).map((l) => l.code), ...tripLanguages])].filter((c) => c !== "en"), [state, tripLanguages]);
  const others = useMemo(() => LANGUAGE_CATALOG.map((l) => l.code).filter((c) => !mine.includes(c) && c !== "en"), [mine]);

  if (!state || !form) return <Loader2 className="size-5 animate-spin text-muted" aria-label="Loading" />;
  if (state.migrationNeeded)
    return (
      <SettingsSection id="language" icon={Languages} title={t("settings.languageTitle")} description={t("settings.languageDescription")}>
        <EmptyState>Run supabase/migrations/010_language.sql in the Supabase SQL editor to turn on the Language section.</EmptyState>
      </SettingsSection>
    );

  /** Saves the whole row with one field changed; Undo puts the old value back. */
  const set = <K extends keyof LanguageSettings>(k: K, v: LanguageSettings[K]) => {
    const before = form;
    const next = { ...form, [k]: v };
    setForm(next);
    return autosave(
      () => saveLanguageSettings(next),
      async () => {
        setForm(before);
        await saveLanguageSettings(before);
      },
    ).then((ok) => {
      if (!ok) setForm(before);
      return { ok };
    });
  };
  const missing = voices ? mine.filter((c) => !voicesFor(voices, c).length) : [];
  const aiStatus = state.languageAi === null ? "Set up AI first" : state.languageAi ? "On" : "Off";

  return (
    <SettingsSection id="language" icon={Languages} title={t("settings.languageTitle")} description={t("settings.languageDescription")}>
      <SettingsSubheading first>{t("settings.languageFields.flashcards")}</SettingsSubheading>
      <SettingRow id="s-card-directions" label={t("settings.language.defaultDirections")} hint={t("settings.languageFields.directionsHint")}>
        <div className="flex flex-wrap gap-3 text-sm">
          {CARD_DIRECTIONS.map((d) => (
            <label key={d} className="flex items-center gap-2">
              <Checkbox
                checked={form.directions.includes(d)}
                onCheckedChange={(on) => {
                  const next = on ? [...form.directions, d] : form.directions.filter((x) => x !== d);
                  if (!next.length) return void toast.error(t("settings.languageFields.keepOneDirection"));
                  void set("directions", next);
                }}
              />
              {DIRECTION_LABEL[d]}
            </label>
          ))}
        </div>
      </SettingRow>
      <SettingRow label={t("settings.language.typingByDefault")} hint={t("settings.languageFields.typingHint")}>
        <Switch checked={form.typing} onCheckedChange={(v) => void set("typing", v)} aria-label={t("settings.language.typingByDefault")} />
      </SettingRow>
      <SettingRow id="s-daily-goal" label={t("settings.language.newPerDay")} htmlFor="s-new-cards">
        <BlurField id="s-new-cards" inputMode="numeric" value={String(form.new_per_day)} className="w-[88px]" validate={(v) => (/^\d+$/.test(v) && Number(v) <= 200 ? null : "0–200")} onCommit={(v) => set("new_per_day", Number(v))} />
      </SettingRow>
      <SettingRow label={t("settings.language.dailyGoal")} htmlFor="s-goal">
        <BlurField id="s-goal" inputMode="numeric" value={String(form.goal_minutes)} className="w-[88px]" validate={(v) => (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 240 ? null : "1–240")} onCommit={(v) => set("goal_minutes", Number(v))} />
      </SettingRow>
      <SettingRow label={t("settings.language.reminder")} hint={t("settings.languageFields.reminderMoved")}>
        <Link href="/settings/travel#s-notify-types" className="text-sm font-medium text-accent">
          {t("settings.languageFields.openNotifications")}
        </Link>
      </SettingRow>

      <SettingsSubheading>{t("settings.language.speech")}</SettingsSubheading>
      <SettingRow id="s-speech" label={t("language.speed")} hint={t("settings.languageFields.speechSpeedHint")}>
        <span className="flex items-center gap-3">
          <input
            type="range"
            min={0.6}
            max={1.2}
            step={0.05}
            value={form.tts_rate}
            aria-label={t("settings.languageFields.speechSpeed")}
            className="accent-[var(--accent)]"
            onChange={(e) => {
              const v = Number(e.target.value);
              setForm({ ...form, tts_rate: v });
              setStoredValue(RATE_KEY, String(v));
              // A slider fires on every step: save once it rests.
              if (rateTimer.current) clearTimeout(rateTimer.current);
              rateTimer.current = setTimeout(() => void set("tts_rate", v), 600);
            }}
          />
          <span className="w-12 text-sm tabular-nums">{form.tts_rate.toFixed(2)}×</span>
        </span>
      </SettingRow>
      <SettingRow label={t("settings.language.translitByDefault")}>
        <Switch checked={form.show_translit} onCheckedChange={(v) => void set("show_translit", v)} aria-label={t("settings.language.translitByDefault")} />
      </SettingRow>
      <SettingRow full label={t("settings.languageFields.voices")} hint={t("settings.languageFields.yourLanguages")}>
        <Collapsible id="language-voices" title={t("settings.languageFields.voicesOnDevice")} summary={voices ? `${mine.length} ${mine.length === 1 ? "language" : "languages"}${missing.length ? ` · ${missing.length} without a voice` : ""}` : undefined}>
          {voices === null ? (
            <Loader2 className="size-4 animate-spin text-muted" />
          ) : (
            <>
              {missing.length ? (
                <p className="mb-2 text-xs text-muted">
                  {missing.length} {missing.length === 1 ? "language has" : "languages have"} no voice on this device ·{" "}
                  <button type="button" className="font-medium text-accent" onClick={() => setHelp((h) => !h)} aria-expanded={help}>
                    {t("settings.languageFields.howToAddVoices")}
                  </button>
                </p>
              ) : null}
              {help ? <p className="mb-2 rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">{isWindows() ? "Windows: Settings → Time & language → Speech → Add voices, pick the language, then reload Atlas." : "Add a text-to-speech voice for the language in your system's language or accessibility settings, then reload Atlas."}</p> : null}
              {mine.length ? (
                <ul className="divide-y divide-border">
                  {mine.map((c) => (
                    <VoiceRow key={c} code={c} saved={added.has(c)} voiceUri={state.languages.find((l) => l.code === c)?.voice_uri ?? null} voices={voices} />
                  ))}
                </ul>
              ) : (
                <EmptyState>{t("settings.languageFields.noLanguages")}</EmptyState>
              )}
              <Button variant="link" size="sm" className="mt-1 px-0" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll}>
                {showAll ? "Hide other languages" : t("settings.languageFields.showAllLanguages", { count: others.length })}
              </Button>
              {showAll ? (
                <ul className="divide-y divide-border">
                  {others.map((c) => (
                    <VoiceRow key={c} code={c} saved={false} voiceUri={null} voices={voices} />
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </Collapsible>
      </SettingRow>

      <SettingsSubheading>{t("settings.aiTitle")}</SettingsSubheading>
      <SettingRow label={t("settings.language.ai")} hint={t("settings.language.aiDescription")}>
        <span className="flex items-center gap-3">
          <StatusChip tone={state.languageAi ? "ok" : "muted"}>{aiStatus}</StatusChip>
          <Link href="/settings/services#s-ai-features" className="text-sm font-medium text-accent">
            {t("common.change")}
          </Link>
        </span>
      </SettingRow>

      <DangerRow id="s-recordings" label={recordings ? t("settings.language.deleteRecordingsCount", { count: recordings }) : t("settings.language.deleteRecordings")} hint={t("settings.languageFields.recordingsHint")}>
        <Button
          variant="ghost"
          size="sm"
          className="text-danger hover:bg-danger-soft"
          disabled={!recordings}
          onClick={async () => {
            if (!(await confirm({ title: t("settings.language.deleteRecordingsTitle"), description: t("settings.language.deleteRecordingsBody"), confirmLabel: t("common.delete"), destructive: true }))) return;
            await deleteAllRecordings();
            setRecordings(0);
            toast.success(t("settings.language.recordingsDeleted"));
          }}
        >
          <Trash2 /> {t("common.delete")}
        </Button>
      </DangerRow>
    </SettingsSection>
  );
}
