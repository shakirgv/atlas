import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { ClientLocale } from "@/components/i18n/client-locale";
import { Caveat, Fraunces, Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { PwaRegister } from "@/components/pwa";
import { NativeChrome } from "@/components/ui/native-chrome";
import { APP_NAME } from "@/lib/config";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin", "latin-ext", "cyrillic"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin", "latin-ext", "cyrillic"] });
/**
 * Windows has no flag emoji (it shows "TR", "IT"…). This tiny Twemoji font covers ONLY the
 * flag code points (unicode-range), so every flag renders the same on every device while all
 * other text keeps using Geist/Fraunces. Self-hosted, CC-BY-4.0 (see app/fonts/*-LICENSE.md).
 */
const flags = localFont({
  src: "./fonts/TwemojiCountryFlags.woff2",
  variable: "--font-flags",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+1F1E6-1F1FF, U+1F3F4, U+E0062-E0063, U+E0065, U+E0067, U+E006C, U+E006E, U+E0073-E0074, U+E0077, U+E007F" }],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  // Fraunces has no Cyrillic: Russian headings fall back to the system serif.
  subsets: ["latin", "latin-ext"],
  axes: ["SOFT", "opsz"],
});

/** Handwriting for the Postcard map poster only, so it isn't preloaded on every page. */
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin", "latin-ext", "cyrillic"], preload: false, display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return {
    title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
    description: t("nav.appTagline"),
    applicationName: APP_NAME,
    appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F2EC" },
    { media: "(prefers-color-scheme: dark)", color: "#0D1117" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${flags.variable} ${geist.variable} ${geistMono.variable} ${fraunces.variable} ${caveat.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <NextIntlClientProvider>
          <ClientLocale locale={locale}>
            <ThemeProvider>
              {children}
              <Toaster />
              <PwaRegister />
              <NativeChrome />
            </ThemeProvider>
          </ClientLocale>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
