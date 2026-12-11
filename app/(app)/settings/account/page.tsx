import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { readPrefs } from "@/lib/prefs";
import { AccountSettings } from "@/components/settings/account-settings";
import { UnitsSection } from "@/components/settings/units-section";

export const metadata: Metadata = { get title() { return tr("pages.settingsAccount.accountSettings"); } };
/** Changing the base currency recalculates expenses in batches from this page. */
export const maxDuration = 60;

export default async function AccountSettingsPage() {
  const { scope } = await getScope();
  const prefs = readPrefs((scope.settings as { prefs?: unknown } | null)?.prefs);
  return <AccountSettings settings={scope.settings} unitsSection={<UnitsSection initial={prefs} />} />;
}
