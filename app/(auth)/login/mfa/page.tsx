import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Compass } from "lucide-react";
import { signOut } from "@/actions/auth";
import { SetupRequired } from "@/components/common/setup-required";
import { APP_NAME, isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils";
import { MfaForm } from "./mfa-form";
import { RecoveryForm } from "./recovery-form";
import { FooterLanguageSwitcher } from "@/components/i18n/language-switcher";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: t("twoFactor") };
}

export default async function MfaPage({ searchParams }: PageProps<"/login/mfa">) {
  if (!isSupabaseConfigured) return <SetupRequired />;
  const sp = await searchParams;
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : null);
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  // Nothing to do here without a factor, or once this session has passed it.
  if (aal?.nextLevel !== "aal2" || aal.currentLevel === "aal2") redirect(next);
  const t = await getTranslations();
  return (
    <main className="grid min-h-dvh place-items-center px-6 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-10 flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-ink text-bg">
            <Compass className="size-5" />
          </div>
          <span className="font-display text-xl font-semibold">{APP_NAME}</span>
        </div>
        <h1 className="text-[32px] font-semibold">{t("auth.mfa.title")}</h1>
        <p className="mt-1.5 text-muted">{t("auth.mfa.description")}</p>
        <MfaForm next={next} />
        <RecoveryForm next={next} />
        <form action={signOut} className="mt-6 text-center">
          <button type="submit" className="min-h-11 text-sm font-medium text-muted hover:text-ink">
            {t("common.signOut")}
          </button>
        </form>
        <div className="mt-6 flex justify-center">
          <FooterLanguageSwitcher />
        </div>
      </div>
    </main>
  );
}
