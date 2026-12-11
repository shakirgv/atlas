"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Loader2, Plug } from "lucide-react";
import { toast } from "sonner";
import { listIntegrations, testIntegration, type IntegrationRow, type ServiceId } from "@/actions/integrations";
import { fmtDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { EmptyState, SettingsSection, StatusChip } from "./ui";

/** Settings → Integrations: status, today's usage and a test per service. Keys never reach the browser. */
export function IntegrationsSection() {
  const t = useTranslations();
  const [rows, setRows] = useState<IntegrationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState<ServiceId | null>(null);
  const [results, setResults] = useState<Partial<Record<ServiceId, { ok: boolean; text: string }>>>({});

  useEffect(() => {
    void listIntegrations().then((r) => (r.ok ? setRows(r.data) : setError(r.error)));
  }, []);

  const test = async (id: ServiceId) => {
    setTesting(id);
    const r = await testIntegration(id);
    setTesting(null);
    setResults((s) => ({ ...s, [id]: r.ok ? { ok: true, text: t("settings.integrations.works", { ms: r.data.ms }) } : { ok: false, text: r.error } }));
    if (!r.ok) toast.error(r.error);
  };

  const missing = rows?.filter((r) => !r.configured).length ?? 0;
  return (
    <SettingsSection id="integrations" icon={Plug} title={t("settings.integrations.title")} description={t("settings.integrations.description")} status={rows ? <StatusChip tone={missing ? "warn" : "ok"}>{missing ? t("settings.integrations.missingCount", { count: missing }) : t("settings.integrations.allSet")}</StatusChip> : null}>
      {error ? (
        <EmptyState>{error}</EmptyState>
      ) : !rows ? (
        <Loader2 className="size-4 animate-spin text-muted" />
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((r) => {
            const res = results[r.id];
            return (
              <li key={r.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {r.name}
                    {r.keyless ? <StatusChip>{t("settings.integrations.noKey")}</StatusChip> : r.configured ? <StatusChip tone="ok">{t("settings.integrations.configured")}</StatusChip> : <StatusChip tone="warn">{t("settings.integrations.missing")}</StatusChip>}
                  </div>
                  <p className="text-xs text-muted">{!r.configured && r.offWithout ? r.offWithout : r.uses}</p>
                  {r.usage ? (
                    <p className="text-xs tabular-nums text-muted">
                      {t("settings.integrationsSection.todayCalls", { today: r.usage.today, daily: r.usage.daily })}{r.usage.lastCallAt ? ` · ${t("settings.integrationsSection.lastCallAt", { date: fmtDateTime(r.usage.lastCallAt) })}` : ""}
                    </p>
                  ) : null}
                  {res ? <p className={res.ok ? "text-xs text-visited" : "text-xs text-danger"}>{res.text}</p> : null}
                </div>
                {r.testable && r.configured ? (
                  <Button size="sm" variant="secondary" className="shrink-0 self-start" disabled={testing !== null} onClick={() => void test(r.id)}>
                    {testing === r.id ? <Loader2 className="animate-spin" /> : null} {t("settings.ai.test")}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </SettingsSection>
  );
}
