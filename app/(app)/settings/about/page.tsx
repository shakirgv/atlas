import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { DataSourcesSection } from "@/components/settings/about-section";

export const metadata: Metadata = { get title() { return tr("settings.about.title"); } };

export default function AboutSettingsPage() {
  return <DataSourcesSection />;
}
