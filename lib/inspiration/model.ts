import { tr } from "@/lib/i18n";
/** Inspiration board: kinds, sources and statuses. Safe on the client and the server. */

export const INSPIRATION_TYPES = ["link", "screenshot", "note"] as const;
export type InspirationType = (typeof INSPIRATION_TYPES)[number];

export const INSPIRATION_SOURCES = ["youtube", "tiktok", "instagram", "article", "other"] as const;
export type InspirationSource = (typeof INSPIRATION_SOURCES)[number];

export const INSPIRATION_STATUSES = ["new", "reviewed", "used", "archived"] as const;
export type InspirationStatus = (typeof INSPIRATION_STATUSES)[number];

export const SUGGESTION_STATUSES = ["pending", "added", "linked", "dismissed"] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

/** Suggestions at or above this confidence are added by "Add all confident". */
export const CONFIDENT = 0.8;

export const SOURCE_LABEL: Record<InspirationSource, string> = { get youtube() { return tr("inspiration.sources.youtube"); }, get tiktok() { return tr("inspiration.sources.tiktok"); }, get instagram() { return tr("inspiration.sources.instagram"); }, get article() { return tr("inspiration.sources.article"); }, get other() { return tr("inspiration.sources.other"); } };
export const STATUS_LABEL: Record<InspirationStatus, string> = { get new() { return tr("inspiration.statuses.new"); }, get reviewed() { return tr("inspiration.statuses.reviewed"); }, get used() { return tr("inspiration.statuses.used"); }, get archived() { return tr("inspiration.statuses.archived"); } };

export const MAX_CAPTION = 20_000;
export const DEFAULT_BOARD_NAME = "Someday";

export const instagramHint = () => tr("inspiration.instagramHint");
export const audioNote = () => tr("inspiration.audioNote");

const host = (url: URL) => url.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, "");

/** Which site a link is from. Anything else that is a web page counts as an article. */
export function detectSource(raw: string): InspirationSource {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "other";
  }
  const h = host(url);
  if (h === "youtube.com" || h === "youtu.be" || h === "music.youtube.com" || h === "youtube-nocookie.com") return "youtube";
  if (h === "tiktok.com" || h.endsWith(".tiktok.com")) return "tiktok";
  if (h === "instagram.com" || h === "instagr.am") return "instagram";
  return url.protocol === "http:" || url.protocol === "https:" ? "article" : "other";
}

/** The YouTube video id of a watch, short, embed or youtu.be link. */
export function youtubeId(raw: string): string | null {
  try {
    const url = new URL(raw);
    const h = host(url);
    const ok = (id: string | null | undefined) => (id && /^[\w-]{11}$/.test(id) ? id : null);
    if (h === "youtu.be") return ok(url.pathname.split("/")[1]);
    if (h.endsWith("youtube.com") || h === "youtube-nocookie.com") {
      const v = url.searchParams.get("v");
      if (v) return ok(v);
      const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
      return ok(m?.[1]);
    }
  } catch {}
  return null;
}

/** The TikTok video id of a full video link (short vm.tiktok.com links have none until they are opened). */
export function tiktokId(raw: string): string | null {
  const m = raw.match(/tiktok\.com\/@[^/]+\/(?:video|photo)\/(\d{6,25})/i) ?? raw.match(/tiktok\.com\/(?:embed\/v2|v)\/(\d{6,25})/i);
  return m?.[1] ?? null;
}

/** The official embed player, loaded only after a click so no third-party script runs before that. */
export function embedUrl(source: InspirationSource, meta: { embedId?: string | null }): string | null {
  if (!meta.embedId) return null;
  if (source === "youtube") return `https://www.youtube-nocookie.com/embed/${meta.embedId}?autoplay=1`;
  if (source === "tiktok") return `https://www.tiktok.com/embed/v2/${meta.embedId}`;
  return null;
}

/** The first http(s) link in shared text ("Look at this! https://vm.tiktok.com/abc/"). */
export function firstUrl(text: string | null | undefined): string | null {
  const m = (text ?? "").match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0].replace(/[).,!?]+$/, "") : null;
}

export type InspirationMeta = {
  embedId?: string | null;
  siteName?: string | null;
  /** Shown on the card when the caption couldn't be read (Instagram without a token, a fetch that failed). */
  hint?: string | null;
  /** The canonical link after redirects. */
  finalUrl?: string | null;
};

export function readMeta(raw: unknown): InspirationMeta {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as InspirationMeta) : {};
}
