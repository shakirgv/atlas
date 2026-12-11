import en from "@/messages/en.json";
import { isDev, PSEUDO_LOCALE, type AppLocale } from "./config";

export type Messages = typeof en;
type Tree = { [key: string]: string | Tree };

const loaders: Record<Exclude<AppLocale, "en" | typeof PSEUDO_LOCALE>, () => Promise<{ default: unknown }>> = {
  az: () => import("@/messages/az.json"),
  ru: () => import("@/messages/ru.json"),
  tr: () => import("@/messages/tr.json"),
};

/**
 * English with the locale's messages laid over it. An empty or missing translation keeps the English text,
 * so a half-translated file always renders. Returns the merged tree and the keys that fell back.
 */
export function withFallback(base: Tree, over: unknown, prefix = "", missing: string[] = []): { messages: Tree; missing: string[] } {
  const src = over && typeof over === "object" ? (over as Record<string, unknown>) : {};
  const out: Tree = {};
  for (const [k, v] of Object.entries(base)) {
    const key = prefix ? `${prefix}.${k}` : k;
    const o = src[k];
    if (typeof v === "string") {
      if (typeof o === "string" && o.trim() !== "") out[k] = o;
      else {
        out[k] = v;
        missing.push(key);
      }
    } else out[k] = withFallback(v, o, key, missing).messages;
  }
  return { messages: out, missing };
}

const cache = new Map<string, Promise<Messages>>();
const warned = new Set<string>();

async function build(locale: AppLocale): Promise<Messages> {
  if (locale === "en") return en;
  if (locale === PSEUDO_LOCALE) {
    const { pseudoMessages } = await import("./pseudo");
    return pseudoMessages(en as unknown as Tree) as unknown as Messages;
  }
  let raw: unknown = {};
  try {
    raw = (await loaders[locale]()).default;
  } catch {
    // A missing or broken file renders in English.
  }
  const { messages, missing } = withFallback(en as unknown as Tree, raw);
  if (isDev && missing.length && !warned.has(locale)) {
    warned.add(locale);
    console.warn(`[i18n] ${locale}: ${missing.length} empty or missing keys fall back to English (e.g. ${missing.slice(0, 5).join(", ")}). Run npm run i18n:check for the list.`);
  }
  return messages as unknown as Messages;
}

/** The messages a locale renders with, English filled in. Built once per server process (every request in dev). */
export function loadMessages(locale: AppLocale): Promise<Messages> {
  if (isDev) return build(locale);
  let p = cache.get(locale);
  if (!p) cache.set(locale, (p = build(locale)));
  return p;
}
