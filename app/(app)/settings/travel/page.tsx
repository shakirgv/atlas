import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { readPrefs } from "@/lib/prefs";
import { countryLanguageCodes } from "@/lib/language/catalog";
import { PlanningSection } from "@/components/settings/planning-section";
import { NotificationsSection } from "@/components/settings/notifications-section";
import { LanguageSection } from "@/components/settings/language-section";
import { SafetySection } from "@/components/settings/safety-section";

export const metadata: Metadata = { get title() { return tr("pages.settingsTravel.travelSettings"); } };

export default async function TravelSettingsPage() {
  const { supabase, scope } = await getScope();
  const s = scope.settings as (typeof scope.settings & { prefs?: unknown; exchange_margin?: number; visa_suggestions?: boolean }) | null;
  const prefs = readPrefs(s?.prefs);
  const real = scope.trips.filter((t) => !t.is_sample).map((t) => t.id);
  const { data: tcs } = real.length ? await supabase.from("trip_countries").select("country_code").in("trip_id", real) : { data: [] };
  const tripLanguages = [...new Set((tcs ?? []).flatMap((c) => countryLanguageCodes(c.country_code)))];
  return (
    <>
      <PlanningSection initial={prefs} margin={Number(s?.exchange_margin ?? 3)} visaOn={s?.visa_suggestions !== false} passportCountry={s?.passport_country ?? null} />
      <NotificationsSection initial={prefs} />
      <LanguageSection tripLanguages={tripLanguages} />
      <SafetySection initial={prefs} />
    </>
  );
}
