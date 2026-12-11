"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Bot, Maximize2, Mic, Pencil, Play, Square, Volume2, X } from "lucide-react";
import { toast } from "sonner";
import type { Phrase } from "@/lib/language/types";
import { sourceLabel } from "@/lib/language/types";
import { canRecord, getRecording, saveRecording } from "@/lib/language/recordings";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

/** "AI · not verified", "Verified" or "Manual". Shown everywhere a phrase appears. */
export function VerificationLabel({ phrase, className }: { phrase: Pick<Phrase, "source" | "verified">; className?: string }) {
  const t = useTranslations();
  const label = sourceLabel(phrase);
  const tone = phrase.verified ? "bg-visited-soft text-ink" : phrase.source === "ai" ? "bg-planned-soft text-ink" : "bg-surface-2 text-muted";
  const Icon = phrase.verified ? BadgeCheck : phrase.source === "ai" ? Bot : Pencil;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", tone, className)} title={phrase.verified ? t("language.phraseBits.checkedByYou") : phrase.source === "ai" ? t("language.phraseBits.aiWarning") : t("language.phraseBits.enteredByYou")}>
      <Icon className="size-3" aria-hidden />
      {label}
    </span>
  );
}

export type Speaker = { available: boolean | null; speak: (text: string, rate?: number) => void; speaking: boolean };

export function SpeakButton({ speaker, text, className, size = "icon-sm" }: { speaker: Speaker; text: string; className?: string; size?: "icon-sm" | "icon" }) {
  const t = useTranslations();
  if (!speaker.available) return null;
  return (
    <Button variant="ghost" size={size} className={className} aria-label={t("language.phraseBits.speak")} title={t("language.phraseBits.speak")} onClick={() => speaker.speak(text)}>
      <Volume2 />
    </Button>
  );
}

/** Hold to record; plays back next to the TTS. Stays on this device. */
export function RecordButton({ phraseId }: { phraseId: string }) {
  const tx = useTranslations();
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [has, setHas] = useState(false);
  const chunks = useRef<Blob[]>([]);
  const supported = canRecord();
  useEffect(() => {
    if (supported) getRecording(phraseId).then((b) => setHas(Boolean(b)), () => {});
  }, [phraseId, supported]);
  if (!supported) return null;

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType });
        if (blob.size > 0) {
          await saveRecording(phraseId, blob);
          setHas(true);
        }
      };
      r.start();
      setRec(r);
    } catch {
      toast.error(tx("language.phraseBits.micUnavailable"));
    }
  };
  const stop = () => {
    rec?.stop();
    setRec(null);
  };
  const play = async () => {
    const b = await getRecording(phraseId);
    if (b) new Audio(URL.createObjectURL(b)).play();
  };
  return (
    <span className="inline-flex items-center">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={rec ? tx("language.phraseBits.recording") : tx("language.phraseBits.holdToRecord")}
        title={tx("language.phraseBits.holdToRecordLocal")}
        className={cn(rec && "text-danger")}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={() => rec && stop()}
        onKeyDown={(e) => e.key === " " && !rec && start()}
        onKeyUp={(e) => e.key === " " && stop()}
      >
        {rec ? <Square /> : <Mic />}
      </Button>
      {has && !rec && (
        <Button variant="ghost" size="icon-sm" aria-label={tx("language.phraseBits.playRecording")} title={tx("language.phraseBits.playRecording")} onClick={play}>
          <Play />
        </Button>
      )}
    </span>
  );
}

/** Large-type card to show someone. */
export function FullscreenPhrase({ phrase, speaker, showTranslit, onClose }: { phrase: Phrase | null; speaker: Speaker; showTranslit: boolean; onClose: () => void }) {
  const t = useTranslations();
  return (
    <Dialog open={Boolean(phrase)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        {phrase && (
          <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 p-6 text-center">
            <DialogTitle className="sr-only">{phrase.english}</DialogTitle>
            <p lang={phrase.language} className="font-display text-[clamp(40px,8vw,88px)] font-semibold leading-tight break-words">
              {phrase.local_text}
            </p>
            {showTranslit && phrase.transliteration && <p className="text-lg text-muted">{phrase.transliteration}</p>}
            <p className="text-sm text-muted">{phrase.english}</p>
            <div className="flex items-center gap-2">
              {speaker.available && (
                <Button size="lg" onClick={() => speaker.speak(phrase.local_text)}>
                  <Volume2 /> {t("language.phraseBits.speak")}
                </Button>
              )}
              <Button size="lg" variant="secondary" onClick={onClose}>
                <X /> {t("common.close")}
              </Button>
            </div>
            <VerificationLabel phrase={phrase} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Compact phrase line for Essentials, SOS and city pages. */
export function PhraseLine({ phrase, speaker, showTranslit, onFullscreen, extra }: { phrase: Phrase; speaker: Speaker; showTranslit: boolean; onFullscreen: (p: Phrase) => void; /** More buttons, such as edit and delete. */ extra?: React.ReactNode }) {
  const t = useTranslations();
  return (
    <li className="flex items-start gap-2 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{phrase.english}</p>
        <p lang={phrase.language} className="text-lg font-medium leading-snug">
          {phrase.local_text}
        </p>
        {showTranslit && phrase.transliteration && <p className="text-xs text-muted">{phrase.transliteration}</p>}
        <VerificationLabel phrase={phrase} className="mt-1" />
      </div>
      <SpeakButton speaker={speaker} text={phrase.local_text} />
      <Button variant="ghost" size="icon-sm" aria-label={t("language.phraseBits.fullScreen")} title={t("language.phraseBits.fullScreen")} onClick={() => onFullscreen(phrase)}>
        <Maximize2 />
      </Button>
      {extra}
    </li>
  );
}
