/**
 * What a saved link is: title, author, thumbnail and caption/description/article text. Server only (no
 * "server-only" import so tests can load the parsers). Every request goes through safeFetch, so a link can't
 * reach a private address. The text read here is untrusted: it is stored as data and only ever reaches the
 * model inside an untrusted block.
 */
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";
import { checkUrl, safeFetch, SafeFetchError, type SafeResponse } from "@/lib/safe-fetch";
import { detectSource, INSTAGRAM_HINT, MAX_CAPTION, tiktokId, youtubeId, type InspirationMeta, type InspirationSource } from "@/lib/inspiration/model";

export type LinkMeta = {
  url: string;
  source: InspirationSource;
  title: string | null;
  author: string | null;
  thumbnailUrl: string | null;
  caption: string | null;
  meta: InspirationMeta;
};

export type Fetcher = typeof safeFetch;

/** Reasons that mean the link itself is unsafe: the save is refused, not just the details. */
export const UNSAFE_REASONS = new Set(["protocol", "credentials", "port", "host", "private_ip"]);

const clean = (s: string | null | undefined, max: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

const cleanText = (s: string | null | undefined) => {
  const t = (s ?? "")
    .replace(/\r/g, "")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
  return t ? t.slice(0, MAX_CAPTION) : null;
};

/** Decodes a page in its own charset (header first, then <meta charset>), falling back to UTF-8. */
export function decodeHtml(res: Pick<SafeResponse, "body" | "charset">): string {
  const head = res.body.subarray(0, 4096).toString("latin1");
  const label = res.charset ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1]?.toLowerCase() ?? "utf-8";
  try {
    return new TextDecoder(label).decode(res.body);
  } catch {
    return new TextDecoder("utf-8").decode(res.body);
  }
}

function json<T>(res: SafeResponse): T {
  return JSON.parse(res.body.toString("utf8")) as T;
}

const absolute = (href: string | null | undefined, base: string) => {
  if (!href) return null;
  try {
    const u = new URL(href, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
};

/** Open Graph title/image/site and the article's readable text, from an HTML page. */
export function parseArticle(html: string, pageUrl: string) {
  const { document } = parseHTML(html);
  const meta = (...names: string[]) => {
    for (const n of names) {
      const el = document.querySelector(`meta[property="${n}"], meta[name="${n}"]`);
      const v = el?.getAttribute("content");
      if (v?.trim()) return v.trim();
    }
    return null;
  };
  const title = clean(meta("og:title", "twitter:title") ?? document.querySelector("title")?.textContent, 300);
  const image = absolute(meta("og:image", "og:image:url", "twitter:image"), pageUrl);
  const author = clean(meta("author", "article:author", "og:article:author", "twitter:creator"), 200);
  const siteName = clean(meta("og:site_name", "application-name"), 120);
  const description = meta("og:description", "description", "twitter:description");
  let text: string | null = null;
  try {
    const article = new Readability(document as unknown as Document, { charThreshold: 200 }).parse();
    text = cleanText(article?.textContent);
  } catch {
    text = null;
  }
  return { title, image, author, siteName, text: text ?? cleanText(description), description: clean(description, 2000) };
}

/** The full description of a YouTube video from its watch page, when it is in the public page data. */
export function youtubeDescription(html: string): string | null {
  const m = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
  if (m) {
    try {
      return cleanText(JSON.parse(`"${m[1]}"`) as string);
    } catch {}
  }
  const { document } = parseHTML(html);
  return cleanText(document.querySelector('meta[property="og:description"], meta[name="description"]')?.getAttribute("content"));
}

type OEmbed = { title?: string; author_name?: string; thumbnail_url?: string; embed_product_id?: string };

/**
 * Reads a link's details. Throws SafeFetchError only for an unsafe link (see UNSAFE_REASONS); any other failure
 * still returns what is known, with a hint the card shows.
 */
export async function fetchLinkMeta(rawUrl: string, deps: { fetch?: Fetcher; instagramToken?: string | null } = {}): Promise<LinkMeta> {
  const fetch = deps.fetch ?? safeFetch;
  const url = checkUrl(rawUrl).href;
  const source = detectSource(url);
  const out: LinkMeta = { url, source, title: null, author: null, thumbnailUrl: null, caption: null, meta: {} };
  const unsafe = (e: unknown) => e instanceof SafeFetchError && UNSAFE_REASONS.has(e.reason);
  try {
    if (source === "youtube") {
      const id = youtubeId(url);
      out.meta.embedId = id;
      const o = json<OEmbed>(await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { accept: ["json"] }));
      out.title = clean(o.title, 300);
      out.author = clean(o.author_name, 200);
      out.thumbnailUrl = o.thumbnail_url ?? (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null);
      if (id) {
        try {
          out.caption = youtubeDescription(decodeHtml(await fetch(`https://www.youtube.com/watch?v=${id}`, { accept: ["html"] })));
        } catch (e) {
          if (unsafe(e)) throw e;
        }
      }
    } else if (source === "tiktok") {
      let full = url;
      if (!tiktokId(full)) {
        // Short share links (vm.tiktok.com) only become a video link after their redirect.
        try {
          full = (await fetch(url, { accept: ["html"] })).url;
        } catch (e) {
          if (unsafe(e)) throw e;
        }
      }
      const o = json<OEmbed>(await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(full)}`, { accept: ["json"] }));
      out.meta.embedId = o.embed_product_id ?? tiktokId(full);
      out.meta.finalUrl = full !== url ? full : null;
      out.author = clean(o.author_name, 200);
      out.thumbnailUrl = o.thumbnail_url ?? null;
      // A TikTok's title is its caption.
      out.caption = cleanText(o.title);
      out.title = clean(o.title, 120);
    } else if (source === "instagram") {
      if (!deps.instagramToken) {
        out.meta.hint = INSTAGRAM_HINT;
      } else {
        const api = `https://graph.facebook.com/v22.0/instagram_oembed?omitscript=true&url=${encodeURIComponent(url)}&access_token=${encodeURIComponent(deps.instagramToken)}`;
        const o = json<OEmbed>(await fetch(api, { accept: ["json"] }));
        out.author = clean(o.author_name, 200);
        out.thumbnailUrl = o.thumbnail_url ?? null;
        out.caption = cleanText(o.title);
        out.title = clean(o.title, 120);
        if (!out.caption) out.meta.hint = "Instagram shared no caption for this post: paste it or add a screenshot.";
      }
    } else {
      const res = await fetch(url, { accept: ["html"] });
      const a = parseArticle(decodeHtml(res), res.url);
      out.title = a.title;
      out.author = a.author;
      out.thumbnailUrl = a.image;
      out.caption = a.text;
      out.meta.siteName = a.siteName;
      out.meta.finalUrl = res.url !== url ? res.url : null;
    }
  } catch (e) {
    if (unsafe(e)) throw e;
    out.meta.hint ??= `Couldn't read this link${e instanceof SafeFetchError ? ` (${e.message.replace(/\.$/, "")})` : ""}. Paste the caption or add a screenshot.`;
  }
  return out;
}
