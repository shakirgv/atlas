import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { epochMs } from "@/lib/dates";
import { CleanupSection } from "@/components/settings/cleanup-section";
import { BackupSection } from "@/components/settings/backup-section";
import { RecapSection, SampleSection } from "@/components/settings/data-sections";
import { DangerSection } from "@/components/settings/danger-section";

export const metadata: Metadata = { title: "Data" };
export const maxDuration = 60;

export default async function DataSettingsPage() {
  const { supabase, scope } = await getScope();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const s = scope.settings as (typeof scope.settings & { prefs?: unknown; last_backup_at?: string | null }) | null;
  return (
    <>
      <CleanupSection />
      <BackupSection lastBackupAt={s?.last_backup_at ?? null} prefs={s?.prefs ?? null} now={epochMs()} />
      <RecapSection />
      <SampleSection hasSample={scope.trips.some((t) => t.is_sample)} hasReal={scope.trips.some((t) => !t.is_sample)} />
      <DangerSection mfaEnabled={Boolean(factors?.totp.length)} />
    </>
  );
}
