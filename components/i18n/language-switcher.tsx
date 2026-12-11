"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Globe, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { changeLocale } from "@/actions/locale";
import { NATIVE_NAMES, selectableLocales, type AppLocale } from "@/i18n/config";
import { cn } from "@/lib/utils";

/**
 * Every language switcher: native names, same URL after the change. `save` also stores the choice in the
 * account (Settings, the user menu); logged-out pages and share pages keep it in this device's cookie only.
 */
export function useChangeLocale(save: boolean) {
  const t = useTranslations("i18n");
  const router = useRouter();
  const [pending, start] = useTransition();
  const change = (next: AppLocale) =>
    start(async () => {
      const res = await changeLocale(next, { save });
      if (!res.ok) return void toast.error(t("changeFailed"));
      if (res.migrationPending) toast.message(t("migrationPending", { file: "supabase/migrations/035_locale.sql" }));
      router.refresh();
    });
  return { change, pending };
}

/** A native select with the languages, for Settings and the user menu. */
export function LanguageSelect({ save = true, className, id }: { save?: boolean; className?: string; id?: string }) {
  const t = useTranslations("i18n");
  const locale = useLocale() as AppLocale;
  const { change, pending } = useChangeLocale(save);
  return (
    <span className={cn("relative inline-flex min-w-0 items-center", className)}>
      <select
        id={id}
        value={locale}
        disabled={pending}
        aria-label={t("label")}
        onChange={(e) => change(e.target.value as AppLocale)}
        className="h-9 w-full min-w-0 appearance-none truncate rounded-[10px] border border-border bg-surface pe-8 ps-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-60"
      >
        {selectableLocales().map((l) => (
          <option key={l} value={l} lang={l === "en-XA" ? "en" : l}>
            {NATIVE_NAMES[l]}
          </option>
        ))}
      </select>
      {pending ? <Loader2 className="pointer-events-none absolute end-2.5 size-4 animate-spin text-muted" /> : <Globe className="pointer-events-none absolute end-2.5 size-4 text-muted" />}
    </span>
  );
}

/** A small text-like switcher for page footers (login, share pages): cookie only. */
export function FooterLanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations("i18n");
  const locale = useLocale() as AppLocale;
  const { change, pending } = useChangeLocale(false);
  return (
    <label className={cn("inline-flex items-center gap-1.5 text-xs text-muted", className)}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />}
      <span className="sr-only">{t("label")}</span>
      <select
        value={locale}
        disabled={pending}
        onChange={(e) => change(e.target.value as AppLocale)}
        className="cursor-pointer appearance-none bg-transparent pe-1 text-xs text-muted underline-offset-2 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        {selectableLocales().map((l) => (
          <option key={l} value={l} lang={l === "en-XA" ? "en" : l}>
            {NATIVE_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
