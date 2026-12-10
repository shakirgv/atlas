import type { Metadata } from "next";
import { DataSourcesSection } from "@/components/settings/about-section";

export const metadata: Metadata = { title: "About" };

export default function AboutSettingsPage() {
  return <DataSourcesSection />;
}
