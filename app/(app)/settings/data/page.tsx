import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { epochMs, todayIso } from "@/lib/dates";
import { readPrefs } from "@/lib/prefs";
import { loadRecapYears } from "@/lib/server/recap";
import { CleanupSection } from "@/components/settings/cleanup-section";
import { BackupSection } from "@/components/settings/backup-section";
import { RecapSection, SampleSection } from "@/components/settings/data-sections";
import { DangerSection } from "@/components/settings/danger-section";

export const metadata: Metadata = { get title() { return tr("settings.nav.groups.data"); } };
export const maxDuration = 60;

export default async function DataSettingsPage() {
  const { supabase, scope } = await getScope();
  const [{ data: factors }, recapYears] = await Promise.all([supabase.auth.mfa.listFactors(), loadRecapYears(supabase, scope.trips.filter((t) => !t.is_sample), todayIso())]);
  const s = scope.settings as (typeof scope.settings & { prefs?: unknown; last_backup_at?: string | null }) | null;
  return (
    <>
      <CleanupSection />
      <BackupSection lastBackupAt={s?.last_backup_at ?? null} prefs={s?.prefs ?? null} now={epochMs()} />
      <RecapSection years={recapYears} initial={readPrefs(s?.prefs)} />
      <SampleSection hasSample={scope.trips.some((t) => t.is_sample)} hasReal={scope.trips.some((t) => !t.is_sample)} />
      <DangerSection mfaEnabled={Boolean(factors?.totp.length)} />
    </>
  );
}
