"use client";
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
  const id = toast.loading(total ? `Recalculating totals… 0 of ${total}` : "Recalculating totals…");
  let offset = 0;
  for (let guard = 0; guard < 10_000; guard++) {
    const res = await recalcBaseAmounts(offset);
    if (!res.ok) return void toast.error(`Recalculation stopped: ${res.error}`, { id });
    offset = res.data.done;
    if (res.data.finished) break;
    toast.loading(`Recalculating totals… ${res.data.done} of ${res.data.total}`, { id });
  }
  toast.success("Totals recalculated ✓", { id });
}

function Profile({ settings }: { settings: Settings | null }) {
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
    toast.success(`Base currency is ${pending} ✓`, { description: res.data.capsConverted ? "Budgets and caps were converted at today's rate." : undefined });
    router.refresh();
    void recalcWithProgress(res.data.total).then(() => router.refresh());
  };

  return (
    <SettingsSection id="profile" icon={User} title="Profile" description="How Atlas greets you, and the currency used for every total.">
      <SettingRow id="s-display-name" label="Display name" htmlFor="s-name" hint="Saved when you leave the field or press Enter.">
        <BlurField id="s-name" value={settings?.display_name ?? ""} placeholder="Your name" className={SELECT_W} maxLength={80} validate={(v) => (v.trim().length > 80 ? "At most 80 characters" : null)} onCommit={(v) => updateSettings({ display_name: v })} />
      </SettingRow>
      <SettingRow id="s-base-currency" label="Base currency" htmlFor="s-cur" hint="Budgets, charts and totals are shown in this currency.">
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
          title={`Switch the base currency to ${pending}?`}
          description={`All totals will be shown in ${pending}. Existing expenses keep their original currency and are converted at the rate of their own date (or today's rate if that's missing).`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPending(null)} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={() => void confirmSwitch()} disabled={busy}>
                {busy ? "Switching…" : `Switch to ${pending}`}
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
  const homeSet = Boolean(settings?.home_city && settings?.home_timezone);
  return (
    <>
      <Profile settings={settings} />
      <Appearance />
      {unitsSection}
      <SettingsSection id="home" icon={House} title="Home & passport" description="Unlocks jet lag (first leg from home), the home-time clock and visa checks for your passport." status={homeSet ? <StatusChip tone="ok">Home set ✓</StatusChip> : <StatusChip tone="warn">Home not set</StatusChip>}>
        <HomeSection settings={settings} />
      </SettingsSection>
    </>
  );
}
