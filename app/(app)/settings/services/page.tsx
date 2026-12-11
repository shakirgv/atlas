import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { AiSection } from "@/components/settings/ai-section";
import { IntegrationsSection } from "@/components/settings/integrations-section";
import { EnrichmentSection } from "@/components/settings/enrichment-section";
import { StorageSection } from "@/components/settings/storage-section";

export const metadata: Metadata = { get title() { return tr("settings.nav.groups.services"); } };
/** "Run a batch now" can take up to ~2 minutes. */
export const maxDuration = 120;

export default function ServicesSettingsPage() {
  return (
    <>
      <AiSection />
      <IntegrationsSection />
      <EnrichmentSection />
      <StorageSection />
    </>
  );
}
