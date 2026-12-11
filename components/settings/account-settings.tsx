"use client";
import { tr } from "@/lib/i18n";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { House, Monitor, Moon, Palette, Sun, User } from "lucide-react";
import { toast } from "sonner";
import { changeBaseCurrency, recalcBaseAmounts, updateSettings } from "@/actions/settings";
import { CURRENCIES } from "@/lib/money";
import type { Settings } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { HomeSection } from "./home-section";
import { LanguageSelect } from "@/components/i18n/language-switcher";
import { autosave, BlurField, Segmented, SELECT_W, SettingRow, SettingsSection, StatusChip } from "./ui";

/** Expenses are recalculated in batches after a base currency change, with progress in one toast. */
async function recalcWithProgress(total: number) {
  const id = toast.loading(total ? tr("settings.accountSettings.recalculatingTotals0", { total }) : tr("settings.accountSettings.recalculatingTotals"));
  let offset = 0;
  for (let guard = 0; guard < 10_000; guard++) {
    const res = await recalcBaseAmounts(offset);
    if (!res.ok) return void toast.error(tr("settings.profileFields.recalcStopped", { error: res.error }), { id });
    offset = res.data.done;
    if (res.data.finished) break;
    toast.loading(tr("settings.accountSettings.recalculatingTotals2", { done: res.data.done, total: res.data.total }), { id });
  }
  toast.success(tr("settings.profileFields.recalculated"), { id });
}

function Profile({ settings }: { settings: Settings | null }) {
  const t = useTranslations();
  const router = useRouter();
  const [base, setBase] = useState(settings?.base_currency ?? "USD");
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const confirmSwitch = async () => {
    if (!pending) return;
    setBusy(true);
    const res = await changeBaseCurrency(pending);
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    setBase(pending);
    setPending(null);
    toast.success(t("settings.profileFields.baseCurrencyIs", { currency: pending }), { description: res.data.capsConverted ? t("settings.accountSettings.budgetsCapsWereConvertedTodays") : undefined });
    router.refresh();
    void recalcWithProgress(res.data.total).then(() => router.refresh());
  };

  return (
    <SettingsSection id="profile" icon={User} title={t("settings.profile")} description={t("settings.profileDescription")}>
      <SettingRow id="s-display-name" label={t("settings.displayName")} htmlFor="s-name" hint={t("settings.ui.saveOnBlur")}>
        <BlurField id="s-name" value={settings?.display_name ?? ""} placeholder={t("settings.yourName")} className={SELECT_W} maxLength={80} validate={(v) => (v.trim().length > 80 ? t("settings.accountSettings.most80Characters") : null)} onCommit={(v) => updateSettings({ display_name: v })} />
      </SettingRow>
      <SettingRow id="s-base-currency" label={t("settings.profileFields.baseCurrency")} htmlFor="s-cur" hint={t("settings.currencyHint")}>
        <NativeSelect id="s-cur" value={base} onChange={(e) => e.target.value !== base && setPending(e.target.value)} className={SELECT_W}>
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </NativeSelect>
      </SettingRow>
      {pending ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && !busy && setPending(null)}
          title={t("settings.switchCurrencyTitle", { currency: pending })}
          description={t("settings.switchCurrencyBody", { currency: pending })}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPending(null)} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => void confirmSwitch()} disabled={busy}>
                {busy ? t("settings.accountSettings.switching") : t("settings.switchCurrency", { currency: pending })}
              </Button>
            </>
          }
        >
          <p className="pb-2 text-sm text-muted">Trip budgets, country budgets and category caps are converted at today&apos;s rate. The recalculation runs in the background with its progress shown here.</p>
        </ResponsiveDialog>
      ) : null}
    </SettingsSection>
  );
}

const noop = () => () => {};

const THEMES = [
  { value: "system" as const, icon: Monitor },
  { value: "light" as const, icon: Sun },
  { value: "dark" as const, icon: Moon },
];

/** The same state as the sidebar's theme switch: both use next-themes and save to settings.theme. */
function Appearance() {
  const t = useTranslations("settings");
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const current = (mounted && (theme as "system" | "light" | "dark")) || "system";
  return (
    <SettingsSection id="appearance" icon={Palette} title={t("appearance")} description={t("appearanceDescription")}>
      <SettingRow id="s-language" label={t("appearanceFields.language")} hint={t("appearanceFields.languageHint")} htmlFor="s-language-select">
        <LanguageSelect id="s-language-select" className={SELECT_W} />
      </SettingRow>
      <SettingRow id="s-theme" label={t("appearanceFields.theme")} hint={t("appearanceFields.themeHint")}>
        <Segmented
          label={t("appearanceFields.theme")}
          value={current}
          options={THEMES.map((o) => ({ ...o, label: t(`appearanceFields.${o.value}`) }))}
          onChange={(v) => {
            const before = current;
            setTheme(v);
            void autosave(
              () => updateSettings({ theme: v }),
              async () => {
                setTheme(before);
                await updateSettings({ theme: before });
              },
            );
          }}
        />
      </SettingRow>
    </SettingsSection>
  );
}

export function AccountSettings({ settings, unitsSection }: { settings: Settings | null; unitsSection?: React.ReactNode }) {
  const t = useTranslations();
  const homeSet = Boolean(settings?.home_city && settings?.home_timezone);
  return (
    <>
      <Profile settings={settings} />
      <Appearance />
      {unitsSection}
      <SettingsSection id="home" icon={House} title={t("settings.homeTitle")} description={t("settings.homeDescription")} status={homeSet ? <StatusChip tone="ok">{t("settings.homeFields.homeSet")}</StatusChip> : <StatusChip tone="warn">{t("settings.homeFields.homeNotSet")}</StatusChip>}>
        <HomeSection settings={settings} />
      </SettingsSection>
    </>
  );
}
