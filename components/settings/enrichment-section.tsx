"use client";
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
  { kind: "country", label: "Country covers" },
  { kind: "city", label: "City covers" },
  { kind: "place", label: "Place covers" },
  { kind: "place-coords", label: "Coordinates" },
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
      toast.success(`Batch done: ${parts.join(", ")}.`);
      if (r.capped.length) toast.message(`Today's cap reached for ${r.capped.map((p) => PROVIDER_NAMES[p] ?? p).join(", ")}.`);
      refresh();
    });

  const ignore = async (f: FailedItem) => {
    const r = await ignoreEnrichmentItem(f.kind, f.id, true);
    if (!r.ok) return void toast.error(r.error);
    setStatus((s) => (s ? { ...s, failed: s.failed.filter((x) => x !== f) } : s));
    toast.success(`${f.name} ignored`, {
      action: {
        label: "Undo",
        onClick: () => void ignoreEnrichmentItem(f.kind, f.id, false).then(refresh),
      },
    });
  };

  const trips = ws.trips.filter((t) => !t.is_sample || t.id === scope);
  const issues = status?.failed.length ?? 0;

  return (
    <SettingsSection id="enrichment" icon={MapPinned} title="Background enrichment" description="Fills in missing place locations and cover photos a few at a time, within each provider's free daily limit." status={status ? <StatusChip tone={issues ? "warn" : "ok"}>{issues ? `${issues} to fix` : "All good ✓"}</StatusChip> : null}>
      <SettingRow label="Scope" htmlFor="enrich-scope" hint="Counts, the batch and the fix list follow this. In All trips a country or city in several trips counts once. Sample trips are left out unless picked.">
        <NativeSelect id="enrich-scope" value={scope} className={SELECT_W} onChange={(e) => setScope(e.target.value)}>
          <option value="all">All trips</option>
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
          <SettingRow full label="Still missing">
            <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-4", loading && "opacity-60")}>
              <Stat label="Places without coordinates" value={status.placesMissingCoords} />
              <Stat label="Countries without a cover" value={status.coversMissing.countries} />
              <Stat label="Cities without a cover" value={status.coversMissing.cities} />
              <Stat label="Places without a cover" value={status.coversMissing.places} />
            </div>
          </SettingRow>
          <SettingRow full label="Today's usage (UTC)" hint="Shared by every scope and the hourly job.">
            <div className="grid gap-2">
              {status.usage.map((u) => {
                const pct = Math.min(100, Math.round((u.today / u.daily) * 100));
                return (
                  <div key={u.provider} className="grid grid-cols-[120px_1fr_auto] items-center gap-3 text-sm">
                    <span>{PROVIDER_NAMES[u.provider] ?? u.provider}</span>
                    <div className="h-2 overflow-hidden rounded-full bg-border" role="meter" aria-valuemin={0} aria-valuemax={u.daily} aria-valuenow={u.today} aria-label={`${PROVIDER_NAMES[u.provider]} calls today`}>
                      <div className={cn("h-full rounded-full", pct >= 100 ? "bg-danger" : "bg-accent")} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="tabular-nums text-xs text-muted">
                      {u.today.toLocaleString()} / {u.daily.toLocaleString()}
                      {u.hourly !== null && ` · ${u.hour}/${u.hourly} this hour`}
                    </span>
                  </div>
                );
              })}
            </div>
          </SettingRow>
          <SettingRow label="Run a batch now" hint="Runs on its own every hour, nearest trips first. Only empty values are filled: coordinates and covers you set yourself are never replaced.">
            <Button size="sm" onClick={run} disabled={running}>
              <Play /> {running ? "Running…" : "Run now"}
            </Button>
            <Button size="sm" variant="ghost" onClick={refresh} disabled={loading || running} aria-label="Refresh">
              <RefreshCw />
            </Button>
          </SettingRow>
          <SettingRow full label="Needs a manual fix" hint="Not found automatically. Fix it by hand, or Ignore it so it stops appearing.">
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
                                  <EyeOff /> Ignore
                                </Button>
                                <Link href={f.href} className="px-2 text-sm font-medium text-accent">
                                  Fix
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
              <EmptyState>Nothing to fix in this scope.</EmptyState>
            )}
          </SettingRow>
        </>
      )}
    </SettingsSection>
  );
}
