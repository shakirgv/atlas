"use client";
import { Database, ExternalLink } from "lucide-react";
import { DATA_SOURCES } from "@/lib/data-sources";
import { SettingRow, SettingsSection, SettingsSubheading } from "./ui";

/** Settings → About → Data sources: every bundled dataset and outside service, with its license. */
export function DataSourcesSection() {
  const groups = [
    { title: "Bundled open data", list: DATA_SOURCES.filter((s) => s.kind === "bundled") },
    { title: "Services Atlas reads from", list: DATA_SOURCES.filter((s) => s.kind === "service") },
  ];
  return (
    <SettingsSection id="data-sources" icon={Database} title="Data sources" description="Open data that ships with Atlas, and the services it reads, with their licenses.">
      {groups.map((g, gi) => (
        <div key={g.title}>
          <SettingsSubheading first={gi === 0}>{g.title}</SettingsSubheading>
          {g.list.map((s) => (
            <SettingRow
              key={s.name}
              label={
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-accent">
                  {s.name} <ExternalLink className="size-3" aria-hidden />
                </a>
              }
              hint={
                <>
                  {s.use}. By {s.by}.{s.file ? <span className="block font-mono text-[11px]">{s.file}</span> : null}
                </>
              }
            >
              {s.licenseUrl ? (
                <a href={s.licenseUrl} target="_blank" rel="noopener noreferrer" className="text-right text-sm text-accent hover:underline">
                  {s.license}
                </a>
              ) : (
                <span className="text-right text-sm">{s.license}</span>
              )}
            </SettingRow>
          ))}
        </div>
      ))}
    </SettingsSection>
  );
}
