"use client";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { BookOpen, Info, Layers, MessagesSquare, Type } from "lucide-react";
import { updateLanguage } from "@/actions/language";
import type { Card, Language, LanguageSettings, Phrase } from "@/lib/language/types";
import { RATE_KEY, VOICE_KEY, useSpeech } from "@/lib/language/speech";
import { setStoredValue, useStoredValue } from "@/lib/language/use-device";
import { hasAlphabet } from "@/lib/language/alphabets";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeSelect } from "@/components/ui/input";
import { Phrasebook } from "./phrasebook";
import { Flashcards } from "./flashcards";
import { AlphabetTrainer } from "./alphabet-trainer";
import { Practice } from "./practice";
import { Checkbox } from "@/components/ui/misc";

export type LanguageDetailProps = {
  language: Language;
  phrases: Phrase[];
  cards: Card[];
  settings: LanguageSettings;
  newStartedToday: number;
  aiOn: boolean;
  tab: string;
};

/** Voice picker + speed for this language. Saved per device (voices differ between devices) and the voice also on the language. */
function SpeechControls({ code, voices, voiceUri, onVoice, rate, onRate }: { code: string; voices: SpeechSynthesisVoice[]; voiceUri: string | null; onVoice: (uri: string) => void; rate: number; onRate: (r: number) => void }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-muted">{t("language.voice")}</span>
        <NativeSelect value={voiceUri ?? ""} onChange={(e) => onVoice(e.target.value)} className="h-8 w-auto max-w-[260px] text-sm" aria-label={t("language.voiceFor", { code })}>
          {voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name}
              {v.localService ? "" : " (online)"}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="flex items-center gap-2">
        <span className="text-muted">{t("language.speed")}</span>
        <input type="range" min={0.6} max={1.2} step={0.05} value={rate} onChange={(e) => onRate(Number(e.target.value))} aria-label={t("language.speechSpeed")} className="accent-[var(--accent)]" />
        <span className="w-10 tabular-nums">{rate.toFixed(2)}×</span>
      </label>
    </div>
  );
}

export function LanguageDetail({ language, phrases, cards, settings, newStartedToday, aiOn, tab }: LanguageDetailProps) {
  const t = useTranslations();
  const storedRate = Number(useStoredValue(RATE_KEY));
  const rate = storedRate >= 0.6 && storedRate <= 1.2 ? storedRate : settings.tts_rate;
  const voiceUri = useStoredValue(VOICE_KEY(language.code)) ?? language.voice_uri;
  const speech = useSpeech(language.code, { voiceUri, rate });
  const deckPhraseIds = useMemo(() => new Set(cards.map((c) => c.phrase_id)), [cards]);
  const [showTranslit, setShowTranslit] = useState(settings.show_translit);

  return (
    <div className="flex flex-col gap-4">
      {speech.available === false ? (
        <p className="flex items-start gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" /> {speech.hint}
        </p>
      ) : speech.available ? (
        <SpeechControls
          code={language.code}
          voices={speech.voices}
          voiceUri={speech.voice?.voiceURI ?? null}
          rate={rate}
          onRate={(r) => setStoredValue(RATE_KEY, String(r))}
          onVoice={(uri) => {
            setStoredValue(VOICE_KEY(language.code), uri);
            void updateLanguage(language.code, { voice_uri: uri });
          }}
        />
      ) : null}
      <label className="flex w-fit items-center gap-2 text-sm text-muted">
        <Checkbox checked={showTranslit} onCheckedChange={(v) => setShowTranslit(v === true)} /> {t("language.showTransliteration")}
      </label>

      <Tabs defaultValue={tab}>
        <TabsList>
          <TabsTrigger value="phrases">
            <BookOpen /> {t("language.tabs.phrasebook")}
          </TabsTrigger>
          <TabsTrigger value="cards">
            <Layers /> {t("language.tabs.flashcards")}
          </TabsTrigger>
          {hasAlphabet(language.code) && (
            <TabsTrigger value="alphabet">
              <Type /> {t("language.tabs.alphabet")}
            </TabsTrigger>
          )}
          {aiOn && (
            <TabsTrigger value="practice">
              <MessagesSquare /> {t("language.tabs.practice")}
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="phrases">
          <Phrasebook language={language} phrases={phrases} deckPhraseIds={deckPhraseIds} speaker={speech} showTranslit={showTranslit} aiOn={aiOn} />
        </TabsContent>
        <TabsContent value="cards">
          <Flashcards language={language} phrases={phrases} cards={cards} settings={settings} newStartedToday={newStartedToday} speaker={speech} showTranslit={showTranslit} />
        </TabsContent>
        {hasAlphabet(language.code) && (
          <TabsContent value="alphabet">
            <AlphabetTrainer language={language} speaker={speech} />
          </TabsContent>
        )}
        {aiOn && (
          <TabsContent value="practice">
            <Practice language={language} speaker={speech} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
