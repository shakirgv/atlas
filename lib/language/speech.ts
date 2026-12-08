"use client";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useStoredValue } from "./use-device";
import { languageName, speechTag } from "./catalog";

/** Voices whose language matches the code (ru matches ru-RU, ru_RU). */
export function voicesFor(voices: SpeechSynthesisVoice[], code: string) {
  const base = code.toLowerCase().split("-")[0]!;
  return voices.filter((v) => v.lang.toLowerCase().replace("_", "-").split("-")[0] === base);
}

/** Best voice: the saved one, else a local "natural" voice, else any local voice, else any. */
export function pickVoice(voices: SpeechSynthesisVoice[], code: string, preferred?: string | null) {
  const list = voicesFor(voices, code);
  if (!list.length) return null;
  const saved = preferred ? list.find((v) => v.voiceURI === preferred) : undefined;
  if (saved) return saved;
  const exact = speechTag(code).toLowerCase();
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|online \(natural\)/i.test(v.name) ? 4 : 0) + (v.localService ? 2 : 0) + (v.lang.toLowerCase().replace("_", "-") === exact ? 1 : 0);
  return [...list].sort((a, b) => score(b) - score(a))[0]!;
}

/**
 * Voice list as an external store. null = still loading (Chrome loads voices asynchronously, and some
 * browsers never fire voiceschanged when there are none, so loading settles after 1.5 s anyway).
 */
const NO_VOICES: SpeechSynthesisVoice[] = [];
let voiceCache: SpeechSynthesisVoice[] | null = null;
let settled = false;

function voiceSnapshot(): SpeechSynthesisVoice[] | null {
  if (!("speechSynthesis" in window)) return NO_VOICES;
  const v = window.speechSynthesis.getVoices();
  if (v.length && (!voiceCache || voiceCache.length !== v.length)) voiceCache = v;
  return voiceCache ?? (settled ? NO_VOICES : null);
}

function subscribeVoices(cb: () => void) {
  if (!("speechSynthesis" in window)) return () => {};
  window.speechSynthesis.addEventListener("voiceschanged", cb);
  const t = settled
    ? null
    : setTimeout(() => {
        settled = true;
        cb();
      }, 1500);
  return () => {
    window.speechSynthesis.removeEventListener("voiceschanged", cb);
    if (t) clearTimeout(t);
  };
}

/** All speech voices once they are ready; null while loading and on the server. */
export function useVoices() {
  return useSyncExternalStore(subscribeVoices, voiceSnapshot, () => null);
}

export function isWindows() {
  if (typeof navigator === "undefined") return false;
  const n = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /windows/i.test(n.userAgentData?.platform ?? n.userAgent);
}

/** Shown instead of speak buttons when no voice exists for the language. */
export function missingVoiceHint(code: string) {
  const name = languageName(code);
  return isWindows()
    ? `Install the ${name} speech pack in Windows Settings → Time & language → Speech, then reload.`
    : `No ${name} voice on this device. Add a ${name} text-to-speech voice in your system's language or accessibility settings, then reload.`;
}

export const RATE_KEY = "atlas-tts-rate";
export const VOICE_KEY = (code: string) => `atlas-tts-voice-${code}`;

/**
 * Speech for one language. `available` is null while voices load, false when there is no voice.
 * Voice and rate come from the arguments, else from this device's last choice.
 */
export function useSpeech(code: string, opts?: { voiceUri?: string | null; rate?: number }) {
  const voices = useVoices();
  const [speaking, setSpeaking] = useState(false);
  const storedVoice = useStoredValue(VOICE_KEY(code));
  const storedRate = Number(useStoredValue(RATE_KEY));
  const voice = voices ? pickVoice(voices, code, opts?.voiceUri ?? storedVoice) : null;
  const speak = useCallback(
    (text: string, rateOverride?: number) => {
      if (!voice || typeof window === "undefined") return;
      const rate = rateOverride ?? opts?.rate ?? (storedRate >= 0.6 && storedRate <= 1.2 ? storedRate : 1);
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = rate;
      u.onend = u.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(u);
    },
    [voice, opts?.rate, storedRate],
  );
  return { voices: voices ? voicesFor(voices, code) : [], voice, available: voices === null ? null : Boolean(voice), speak, speaking, hint: missingVoiceHint(code) };
}
