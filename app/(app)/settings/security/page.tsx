import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { getVaultState } from "@/lib/vault";
import { isSharingEnabled } from "@/lib/supabase/admin";
import { SecuritySection } from "@/components/settings/security-section";
import { SessionsSection } from "@/components/settings/sessions-section";
import { DocumentPrivacySection } from "@/components/settings/document-privacy-section";
import { ShareLinksSettings } from "@/components/settings/share-links-section";
import { ActivitySection } from "@/components/settings/activity-section";

export const metadata: Metadata = { get title() { return tr("settings.nav.groups.security"); } };

export default async function SecuritySettingsPage() {
  const { supabase, scope } = await getScope();
  const [{ data: factors }, vault] = await Promise.all([supabase.auth.mfa.listFactors(), getVaultState()]);
  return (
    <>
      <SecuritySection mfaEnabled={Boolean(factors?.totp.length)} hasPin={vault.hasPin} timeout={scope.settings?.lock_timeout_minutes ?? 5} />
      <SessionsSection />
      <DocumentPrivacySection />
      <ShareLinksSettings enabled={isSharingEnabled()} />
      <ActivitySection />
    </>
  );
}
