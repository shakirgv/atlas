import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Compass } from "lucide-react";
import { SetupRequired } from "@/components/common/setup-required";
import { StaticWorld } from "@/components/map/static-world";
import { APP_NAME, isSupabaseConfigured } from "@/lib/config";
import { LoginForm } from "./login-form";
import { FooterLanguageSwitcher } from "@/components/i18n/language-switcher";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: t("signIn") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (!isSupabaseConfigured) return <SetupRequired />;
  const [sp, t] = await Promise.all([searchParams, getTranslations("auth")]);
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden border-e border-border bg-surface-2 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-ink text-bg">
            <Compass className="size-5" />
          </div>
          <span className="font-display text-xl font-semibold">{APP_NAME}</span>
        </div>
        <StaticWorld
          className="pointer-events-none !absolute inset-0 opacity-90"
          highlight={["TR", "IT", "JP"]}
        />
        <div className="relative max-w-md">
          <p className="font-display text-[40px] font-semibold leading-[1.05]">
            {t.rich("heroTitle", { strong: (chunks) => <span className="text-accent">{chunks}</span> })}
          </p>
          <p className="mt-3 text-muted">{t("heroSubtitle")}</p>
        </div>
      </section>
      <section className="flex flex-col items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <div className="grid size-9 place-items-center rounded-xl bg-ink text-bg">
              <Compass className="size-5" />
            </div>
            <span className="font-display text-xl font-semibold">{APP_NAME}</span>
          </div>
          <h1 className="text-[32px] font-semibold">{t("welcomeBack")}</h1>
          <p className="mt-1.5 text-muted">{t("continueJourney")}</p>
          <LoginForm next={next} signedOut={sp.signed_out === "1"} />
          <div className="mt-8 flex justify-center">
            <FooterLanguageSwitcher />
          </div>
        </div>
      </section>
    </main>
  );
}
