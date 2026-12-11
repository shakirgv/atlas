"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { EyeOff, Loader2, MapPinned, Play, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ignoreEnrichmentItem, loadEnrichmentStatus, runEnrichmentNow } from "@/actions/enrichment";
import type { EnrichmentStatus, FailedItem } from "@/lib/server/enrichment";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { useWorkspace } from "@/components/shell/workspace";
import { Collapsible, EmptyState, SELECT_W, SettingRow, SettingsSection, StatusChip } from "./ui";

export const PROVIDER_NAMES: Record<string, string> = {
  tomtom: "TomTom",
  photon: "Photon",
  nominatim: "Nominatim",
  unsplash: "Unsplash",
  foursquare: "Foursquare",
  wikimedia: "Wikipedia & Commons",
};

const GROUPS: { kind: FailedItem["kind"]; label: string }[] = [
  { kind: "country", get label() { return tr("settings.enrichment.kinds.countryCover"); } },
  { kind: "city", get label() { return tr("settings.enrichment.kinds.cityCover"); } },
  { kind: "place", get label() { return tr("settings.enrichment.kinds.placeCover"); } },
  { kind: "place-coords", get label() { return tr("settings.enrichment.kinds.placeLocation"); } },
];

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}

/** Settings → Background enrichment: per trip or all trips; what is missing, provider usage, manual fixes. */
export function EnrichmentSection() {
  const tx = useTranslations();
  const ws = useWorkspace();
  const [scope, setScope] = useState<string>(ws.isAll || !ws.activeTripId ? "all" : ws.activeTripId);
  const [status, setStatus] = useState<EnrichmentStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [running, startRunning] = useTransition();
  const tripId = scope === "all" ? null : scope;

  const refresh = useCallback(() => {
    startLoading(async () => {
      const res = await loadEnrichmentStatus(tripId);
      if (res.ok) {
        setStatus(res.data);
        setError(null);
      } else setError(res.error);
    });
  }, [tripId]);
  useEffect(refresh, [refresh]);

  const run = () =>
    startRunning(async () => {
      const res = await runEnrichmentNow(tripId);
      if (!res.ok) return void toast.error(res.error);
      const r = res.data;
      const parts = [`${r.geocoded} located`, `${r.covers} covers`];
      if (r.geocodeNotFound + r.coverNotFound) parts.push(`${r.geocodeNotFound + r.coverNotFound} not found`);
      if (r.geocodeErrors + r.coverErrors) parts.push(`${r.geocodeErrors + r.coverErrors} to retry`);
      toast.success(tx("settings.enrichment.batchDone", { summary: parts.join(", ") }));
      if (r.capped.length) toast.message(tx("settings.enrichment.capReached", { providers: r.capped.map((p) => PROVIDER_NAMES[p] ?? p).join(", ") }));
      refresh();
    });

  const ignore = async (f: FailedItem) => {
    const r = await ignoreEnrichmentItem(f.kind, f.id, true);
    if (!r.ok) return void toast.error(r.error);
    setStatus((s) => (s ? { ...s, failed: s.failed.filter((x) => x !== f) } : s));
    toast.success(tx("settings.enrichmentFields.ignored", { name: f.name }), {
      action: {
        label: tx("settings.ui.undo"),
        onClick: () => void ignoreEnrichmentItem(f.kind, f.id, false).then(refresh),
      },
    });
  };

  const trips = ws.trips.filter((t) => !t.is_sample || t.id === scope);
  const issues = status?.failed.length ?? 0;

  return (
    <SettingsSection id="enrichment" icon={MapPinned} title={tx("settings.enrichmentTitle")} description={tx("settings.enrichmentDescription")} status={status ? <StatusChip tone={issues ? "warn" : "ok"}>{issues ? tx("settings.enrichmentFields.toFix", { count: issues }) : tx("settings.enrichmentFields.allGood")}</StatusChip> : null}>
      <SettingRow label={tx("settings.enrichmentFields.scope")} htmlFor="enrich-scope" hint={tx("settings.enrichmentFields.scopeHint")}>
        <NativeSelect id="enrich-scope" value={scope} className={SELECT_W} onChange={(e) => setScope(e.target.value)}>
          <option value="all">{tx("settings.enrichmentFields.allTrips")}</option>
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
              {t.is_sample ? " (Sample)" : ""}
            </option>
          ))}
        </NativeSelect>
      </SettingRow>
      {error ? (
        <EmptyState>{error}</EmptyState>
      ) : !status ? (
        <Loader2 className="size-4 animate-spin text-muted" />
      ) : (
        <>
          <SettingRow full label={tx("settings.enrichmentFields.stillMissing")}>
            <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-4", loading && "opacity-60")}>
              <Stat label={tx("settings.enrichment.placesNoCoordinates")} value={status.placesMissingCoords} />
              <Stat label={tx("settings.enrichment.countriesNoCover")} value={status.coversMissing.countries} />
              <Stat label={tx("settings.enrichment.citiesNoCover")} value={status.coversMissing.cities} />
              <Stat label={tx("settings.enrichment.placesNoCover")} value={status.coversMissing.places} />
            </div>
          </SettingRow>
          <SettingRow full label={tx("settings.enrichment.usage")} hint={tx("settings.enrichmentFields.usageHint")}>
            <div className="grid gap-2">
              {status.usage.map((u) => {
                const pct = Math.min(100, Math.round((u.today / u.daily) * 100));
                return (
                  <div key={u.provider} className="grid grid-cols-[120px_1fr_auto] items-center gap-3 text-sm">
                    <span>{PROVIDER_NAMES[u.provider] ?? u.provider}</span>
                    <div className="h-2 overflow-hidden rounded-full bg-border" role="meter" aria-valuemin={0} aria-valuemax={u.daily} aria-valuenow={u.today} aria-label={tx("settings.enrichment.calls", { provider: PROVIDER_NAMES[u.provider] })}>
                      <div className={cn("h-full rounded-full", pct >= 100 ? "bg-danger" : "bg-accent")} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="tabular-nums text-xs text-muted">
                      {u.today.toLocaleString()} / {u.daily.toLocaleString()}
                      {u.hourly !== null && ` · ${tx("settings.enrichmentSection.thisHour", { hour: u.hour, hourly: u.hourly })}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </SettingRow>
          <SettingRow label={tx("settings.enrichment.runNow")} hint={tx("settings.enrichment.hourlyNote")}>
            <Button size="sm" onClick={run} disabled={running}>
              <Play /> {running ? tx("settings.enrichment.running") : tx("settings.enrichmentFields.runNowButton")}
            </Button>
            <Button size="sm" variant="ghost" onClick={refresh} disabled={loading || running} aria-label={tx("common.refresh")}>
              <RefreshCw />
            </Button>
          </SettingRow>
          <SettingRow full label={tx("settings.enrichment.needsFix")} hint={tx("settings.enrichmentFields.fixHint")}>
            {issues ? (
              <Collapsible id="enrichment-fixes" title={`${issues} ${issues === 1 ? "item" : "items"}`} summary={GROUPS.map((g) => [g.label, status.failed.filter((f) => f.kind === g.kind).length] as const).filter(([, n]) => n).map(([l, n]) => `${l} ${n}`).join(" · ")}>
                <div className="flex flex-col gap-3">
                  {GROUPS.map((g) => {
                    const list = status.failed.filter((f) => f.kind === g.kind);
                    if (!list.length) return null;
                    return (
                      <div key={g.kind}>
                        <h4 className="pb-1 text-xs font-semibold text-muted">
                          {g.label} ({list.length})
                        </h4>
                        <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                          {list.map((f) => (
                            <li key={`${f.kind}:${f.id}`} className="flex items-center justify-between gap-3 p-2 text-sm">
                              <div className="min-w-0">
                                <div className="truncate font-medium">{f.name}</div>
                                {f.reason ? <div className="truncate text-xs text-muted">{f.reason}</div> : null}
                              </div>
                              <span className="flex shrink-0 items-center gap-1">
                                <Button variant="ghost" size="sm" onClick={() => void ignore(f)}>
                                  <EyeOff /> {tx("settings.enrichmentFields.ignore")}
                                </Button>
                                <Link href={f.href} className="px-2 text-sm font-medium text-accent">
                                  {tx("settings.enrichment.fix")}
                                </Link>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </Collapsible>
            ) : (
              <EmptyState>{tx("settings.enrichmentFields.nothingToFix")}</EmptyState>
            )}
          </SettingRow>
        </>
      )}
    </SettingsSection>
  );
}
