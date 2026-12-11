"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Globe, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { changeLocale } from "@/actions/locale";
import { NATIVE_NAMES, selectableLocales, type AppLocale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { NativeSelect } from "@/components/ui/select";

/**
 * Every language switcher: native names, same URL after the change. `save` also stores the choice in the
 * account when someone is signed in; logged-out visitors keep it in this device's cookie only.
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

/** The app's own select with the languages, for Settings and the user menu. */
export function LanguageSelect({ save = true, className, id }: { save?: boolean; className?: string; id?: string }) {
  const t = useTranslations("i18n");
  const locale = useLocale() as AppLocale;
  const { change, pending } = useChangeLocale(save);
  return (
    <span className={cn("relative inline-flex min-w-0 items-center gap-2", className)}>
      <NativeSelect id={id} value={locale} disabled={pending} aria-label={t("label")} onChange={(e) => change(e.target.value as AppLocale)} className="min-w-0 flex-1">
        {selectableLocales().map((l) => (
          <option key={l} value={l} lang={l === "en-XA" ? "en" : l}>
            {NATIVE_NAMES[l]}
          </option>
        ))}
      </NativeSelect>
      {pending ? <Loader2 className="size-4 shrink-0 animate-spin text-muted" aria-hidden /> : null}
    </span>
  );
}

/** A small text-like switcher for page footers (login, share and emergency pages): this device's cookie, and the account's language when someone is signed in. */
export function FooterLanguageSwitcher({ className }: { className?: string }) {
  const t = useTranslations("i18n");
  const locale = useLocale() as AppLocale;
  const { change, pending } = useChangeLocale(true);
  return (
    <div className={cn("inline-flex items-center gap-1.5 text-xs text-muted", className)}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />}
      <NativeSelect variant="ghost" value={locale} disabled={pending} aria-label={t("label")} onChange={(e) => change(e.target.value as AppLocale)} triggerClassName="h-auto px-0 text-xs text-muted hover:text-ink">
        {selectableLocales().map((l) => (
          <option key={l} value={l} lang={l === "en-XA" ? "en" : l}>
            {NATIVE_NAMES[l]}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
