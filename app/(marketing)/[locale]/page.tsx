import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  ArrowRight,
  BookOpen,
  Camera,
  Compass,
  FileLock2,
  KeyRound,
  Languages,
  LifeBuoy,
  Link2,
  Luggage,
  MessageCircle,
  Route,
  ShieldCheck,
  Ticket,
  Wallet,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StaticMap } from "@/components/map/static-map";
import { ProductPreview } from "@/components/marketing/product-preview";
import { hreflangAlternates } from "@/i18n/hreflang";
import { isLocale, LOCALES, NATIVE_NAMES, type Locale } from "@/i18n/config";
import { APP_NAME } from "@/lib/config";

/** Where "Get started" leads. Sign-up is not open yet, so it is the sign-in page until /signup exists. */
const START_HREF = "/login";

/** Countries on the sample world map, coloured like the app's own statuses. */
const MAP_FILLS: Record<string, string> = {
  PT: "var(--visited)",
  ES: "var(--visited)",
  IT: "var(--visited)",
  TR: "var(--visited)",
  GE: "var(--visited)",
  JP: "var(--planned)",
  MA: "var(--planned)",
  PE: "var(--wishlist)",
  NO: "var(--wishlist)",
  NZ: "var(--dream)",
  IS: "var(--dream)",
};

const FEATURES = [
  { key: "itinerary", icon: Route },
  { key: "budget", icon: Wallet },
  { key: "bookings", icon: Ticket },
  { key: "documents", icon: FileLock2 },
  { key: "packing", icon: Luggage },
  { key: "memories", icon: Camera },
  { key: "assistant", icon: MessageCircle },
  { key: "sos", icon: LifeBuoy },
  { key: "language", icon: Languages },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

const PRIVACY = [
  { key: "pin", icon: KeyRound },
  { key: "twoFactor", icon: ShieldCheck },
  { key: "offline", icon: WifiOff },
  { key: "sharing", icon: Link2 },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

const STEPS = ["plan", "travel", "remember"] as const;

export async function generateMetadata({ params }: PageProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "marketing.landing" });
  const title = t("metaTitle", { app: APP_NAME });
  const description = t("metaDescription");
  return {
    title: { absolute: title },
    description,
    alternates: hreflangAlternates(locale, "/"),
    openGraph: { type: "website", siteName: APP_NAME, title, description, locale },
    twitter: { card: "summary", title, description },
  };
}

function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-xl bg-ink text-bg">
        <Compass className="size-5" />
      </span>
      <span className="font-display text-xl font-semibold">{APP_NAME}</span>
    </span>
  );
}

export default async function MarketingHome({ params }: PageProps<"/[locale]">) {
  const { locale: param } = await params;
  const locale = param as Locale;
  setRequestLocale(locale);
  const [t, tn, tAuth, tStatus, tNav, tLang] = await Promise.all([
    getTranslations("marketing.landing"),
    getTranslations("marketing.nav"),
    getTranslations("auth"),
    getTranslations("enums.geoStatus"),
    getTranslations("nav"),
    getTranslations("i18n"),
  ]);

  return (
    <div className="min-h-dvh overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-[10px] focus:bg-surface focus:px-4 focus:py-2 focus:shadow-lift">
        {tNav("skipToContent")}
      </a>

      <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link href={`/${locale}`} aria-label={tNav("appHome", { app: APP_NAME })}>
            <Logo />
          </Link>
          <nav aria-label={tNav("main")} className="flex items-center gap-1 sm:gap-2">
            <a href="#features" className="hidden rounded-[10px] px-3 py-2 text-sm text-muted transition-colors hover:text-ink md:inline-flex">
              {tn("features")}
            </a>
            <a href="#privacy" className="hidden rounded-[10px] px-3 py-2 text-sm text-muted transition-colors hover:text-ink md:inline-flex">
              {tn("privacy")}
            </a>
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">{tAuth("signIn")}</Link>
            </Button>
            <Button asChild size="sm">
              <Link href={START_HREF}>{tn("getStarted")}</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <section className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[620px] bg-[radial-gradient(60%_60%_at_80%_10%,var(--accent-soft),transparent_70%)]" />
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
            <div>
              <p className="eyebrow">{t("eyebrow")}</p>
              <h1 className="mt-4 text-[40px] font-semibold leading-[1.04] sm:text-[56px]">
                {t.rich("heroTitle", { strong: (chunks) => <span className="text-accent">{chunks}</span> })}
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">{t("heroSubtitle", { app: APP_NAME })}</p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link href={START_HREF}>
                    {tn("getStarted")}
                    <ArrowRight className="rtl:rotate-180" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <a href="#features">{t("ctaSecondary")}</a>
                </Button>
              </div>
              <p className="mt-5 text-sm text-muted">{t("heroNote")}</p>
            </div>
            <ProductPreview locale={locale} />
          </div>
        </section>

        {/* World map */}
        <section className="border-y border-border bg-surface-2">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <p className="eyebrow">{t("map.eyebrow")}</p>
              <h2 className="mt-3 text-[28px] font-semibold sm:text-[40px]">{t("map.title")}</h2>
              <p className="mt-4 text-muted">{t("map.body")}</p>
              <ul className="mt-6 flex flex-wrap gap-2 text-sm">
                {(["visited", "planned", "wishlist", "dream"] as const).map((status) => (
                  <li key={status} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1">
                    <span aria-hidden className="size-2.5 rounded-full" style={{ background: `var(--${status})` }} />
                    {tStatus(status)}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card overflow-hidden p-0">
              <StaticMap label={t("map.title")} fills={MAP_FILLS} className="aspect-[16/10] w-full" />
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <div className="max-w-2xl">
              <p className="eyebrow">{t("features.eyebrow")}</p>
              <h2 className="mt-3 text-[28px] font-semibold sm:text-[40px]">{t("features.title")}</h2>
            </div>
            <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ key, icon: Icon }) => (
                <li key={key} className="card card-hover p-6">
                  <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                    <Icon className="size-5" />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{t(`features.${key}.title`)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{t(`features.${key}.body`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Steps */}
        <section className="border-y border-border bg-surface-2">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
            <h2 className="max-w-2xl text-[28px] font-semibold sm:text-[40px]">{t("steps.title")}</h2>
            <ol className="mt-12 grid gap-8 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step} className="relative border-t-2 border-ink pt-5">
                  <span className="num font-display text-[40px] font-semibold leading-none text-accent">{i + 1}</span>
                  <h3 className="mt-3 text-xl font-semibold">{t(`steps.${step}.title`)}</h3>
                  <p className="mt-2 text-muted">{t(`steps.${step}.body`)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Privacy */}
        <section id="privacy" className="scroll-mt-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.4fr]">
            <div>
              <p className="eyebrow">{t("privacy.eyebrow")}</p>
              <h2 className="mt-3 text-[28px] font-semibold sm:text-[40px]">{t("privacy.title")}</h2>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {PRIVACY.map(({ key, icon: Icon }) => (
                <li key={key} className="flex gap-4 rounded-[16px] border border-border bg-surface p-5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-visited-soft text-visited">
                    <Icon className="size-5" />
                  </span>
                  <p className="text-sm leading-relaxed">{t(`privacy.${key}`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Closing call to action */}
        <section className="px-5 pb-20 sm:px-8">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[24px] bg-ink px-8 py-14 text-bg sm:px-14">
            <div aria-hidden className="absolute -end-24 -top-24 size-72 rounded-full bg-accent/25" />
            <div aria-hidden className="absolute -bottom-32 end-40 size-64 rounded-full bg-visited/20" />
            <div className="relative max-w-xl">
              <BookOpen className="size-6 text-accent" aria-hidden />
              <h2 className="mt-4 text-[28px] font-semibold sm:text-[40px]">{t("cta.title")}</h2>
              <p className="mt-3 text-bg/75">{t("cta.body", { app: APP_NAME })}</p>
              <Button asChild size="lg" className="mt-8">
                <Link href={START_HREF}>
                  {tn("getStarted")}
                  <ArrowRight className="rtl:rotate-180" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <Logo />
            <p className="mt-2 text-sm text-muted">{tNav("appTagline")}</p>
          </div>
          <div className="flex flex-col gap-3 sm:items-end">
            <nav aria-label={tLang("label")} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {LOCALES.map((l) => (
                <Link
                  key={l}
                  href={`/${l}`}
                  hrefLang={l}
                  lang={l}
                  aria-current={l === locale ? "page" : undefined}
                  className={l === locale ? "font-medium text-ink" : "text-muted transition-colors hover:text-ink"}
                >
                  {NATIVE_NAMES[l]}
                </Link>
              ))}
            </nav>
            <p className="text-xs text-muted">{t("footer.copyright", { year: new Date().getFullYear(), app: APP_NAME })}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
