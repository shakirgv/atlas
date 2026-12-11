import type { Metadata } from "next";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "./config";

/**
 * Metadata alternates for a marketing page that exists in every language: the canonical URL in `locale`,
 * one hreflang link per language and x-default (English). `path` is the page without its locale
 * ("/" or "/pricing"). Relative URLs resolve against metadataBase.
 */
export function hreflangAlternates(locale: Locale, path = "/"): NonNullable<Metadata["alternates"]> {
  const clean = path === "/" || path === "" ? "" : `/${path.replace(/^\/+|\/+$/g, "")}`;
  const url = (l: Locale) => `/${l}${clean}`;
  const languages: Record<string, string> = Object.fromEntries(LOCALES.map((l) => [l, url(l)]));
  languages["x-default"] = url(DEFAULT_LOCALE);
  return { canonical: url(locale), languages };
}
