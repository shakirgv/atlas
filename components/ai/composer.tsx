"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import imageCompression from "browser-image-compression";
import { ArrowUp, ImagePlus, Mic, MicOff, Square, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { ImageAttachment } from "./use-chat";
import { NativeSelect } from "@/components/ui/input";

const VOICE_LANGS = [
  { value: "az-AZ", label: "AZ" },
  { value: "en-US", label: "EN" },
  { value: "ru-RU", label: "RU" },
] as const;
const LANG_KEY = "atlas-ai-voice-lang";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>; resultIndex: number }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

function speechCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

async function toAttachment(file: File): Promise<ImageAttachment> {
  // Photos and screenshots only, resized so they stay cheap for vision.
  const small = await imageCompression(file, { maxWidthOrHeight: 1568, maxSizeMB: 1.5, fileType: "image/jpeg", useWebWorker: true });
  const dataUrl = await imageCompression.getDataUrlFromFile(small);
  return { mediaType: "image/jpeg", base64: dataUrl.split(",")[1] ?? "", preview: dataUrl };
}

export function Composer({ busy, disabled, onSend, onStop, autoFocus, placeholder }: { busy: boolean; disabled?: boolean; onSend: (text: string, images: ImageAttachment[]) => void; onStop: () => void; autoFocus?: boolean; placeholder?: string }) {
  const t = useTranslations();
  const [text, setText] = useState("");
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState<string>("en-US");
  const [voice, setVoice] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<Recognition | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setVoice(Boolean(speechCtor()));
      setLang(localStorage.getItem(LANG_KEY) ?? "en-US");
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const addFiles = async (files: FileList | File[]) => {
    const list = [...files].filter((f) => f.type.startsWith("image/") && f.type !== "image/svg+xml");
    if (!list.length) return void toast.error(t("assistant.composer.onlyImages"));
    try {
      const next = await Promise.all(list.slice(0, 4 - images.length).map(toAttachment));
      setImages((cur) => [...cur, ...next].slice(0, 4));
    } catch {
      toast.error(t("assistant.composer.imageUnreadable"));
    }
  };

  const submit = () => {
    if (busy || disabled || (!text.trim() && !images.length)) return;
    recRef.current?.stop();
    onSend(text.trim(), images);
    setText("");
    setImages([]);
  };

  const toggleMic = () => {
    if (listening) return recRef.current?.stop();
    const Ctor = speechCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = true;
    const base = text ? `${text} ` : "";
    rec.onresult = (e) => {
      let said = "";
      for (let i = 0; i < e.results.length; i++) said += e.results[i]![0]!.transcript;
      setText(base + said);
    };
    rec.onerror = (e) => e.error !== "aborted" && e.error !== "no-speech" && toast.error(t("assistant.composer.voiceStopped"));
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  return (
    <div className="rounded-2xl border border-border bg-surface p-2 shadow-[0_1px_2px_rgb(0_0_0/0.04)] focus-within:border-accent">
      {images.length > 0 && (
        <div className="flex gap-2 px-1 pb-2">
          {images.map((img, i) => (
            <div key={i} className="relative">
              <img src={img.preview} alt={t("assistant.composer.attachment")} className="size-14 rounded-lg object-cover" />
              <button type="button" aria-label={t("assistant.composer.removeImage")} onClick={() => setImages((c) => c.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-ink text-bg">
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <textarea
        ref={areaRef}
        rows={1}
        value={text}
        autoFocus={autoFocus}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        onPaste={(e) => {
          const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
          if (files.length) {
            e.preventDefault();
            void addFiles(files);
          }
        }}
        placeholder={disabled ? t("assistant.composer.unavailable") : (placeholder ?? t("assistant.composer.placeholder"))}
        aria-label={t("assistant.composer.message")}
        className="block max-h-[200px] w-full resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none placeholder:text-muted/80"
      />
      <div className="flex items-center gap-1 pt-1">
        <Button type="button" size="icon-sm" variant="ghost" aria-label={t("assistant.composer.attach")} onClick={() => fileRef.current?.click()} disabled={disabled || images.length >= 4}>
          <ImagePlus />
        </Button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic" multiple hidden onChange={(e) => (e.target.files && void addFiles(e.target.files), (e.target.value = ""))} />
        {voice && (
          <>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={listening ? t("assistant.composer.stopVoice") : t("assistant.composer.voice")} onClick={toggleMic} disabled={disabled} className={cn(listening && "text-accent")}>
              {listening ? <MicOff /> : <Mic />}
            </Button>
            <NativeSelect
              variant="ghost"
              aria-label={t("assistant.composer.voiceLanguage")}
              value={lang}
              onChange={(e) => {
                setLang(e.target.value);
                localStorage.setItem(LANG_KEY, e.target.value);
              }}
              triggerClassName="text-muted hover:text-ink"
            >
              {VOICE_LANGS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </NativeSelect>
          </>
        )}
        <div className="ml-auto">
          {busy ? (
            <Button type="button" size="icon-sm" variant="secondary" aria-label={t("common.stop")} onClick={onStop}>
              <Square className="fill-current" />
            </Button>
          ) : (
            <Button type="button" size="icon-sm" aria-label={t("common.send")} onClick={submit} disabled={disabled || (!text.trim() && !images.length)}>
              <ArrowUp />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
