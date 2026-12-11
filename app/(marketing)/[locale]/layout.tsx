import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { isLocale, LOCALES } from "@/i18n/config";

/**
 * The public marketing site, one URL per language: /en, /az, /ru, /tr (and later /az/pricing…).
 * The landing page (/en, /az, /ru, /tr) is the first page here. The proxy (lib/supabase/middleware) already passes the URL's locale to
 * next-intl and remembers it in the NEXT_LOCALE cookie; pages here set their metadata with
 * hreflangAlternates (i18n/hreflang) so search engines link the language versions together.
 * App pages never move under a locale prefix.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export default async function MarketingLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return children;
}
