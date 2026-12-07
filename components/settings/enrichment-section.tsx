"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Play, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { loadEnrichmentStatus, runEnrichmentNow } from "@/actions/enrichment";
import type { EnrichmentStatus, FailedItem } from "@/lib/server/enrichment";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const PROVIDER_NAMES: Record<string, string> = {
  tomtom: "TomTom",
  photon: "Photon",
  nominatim: "Nominatim",
  unsplash: "Unsplash",
  foursquare: "Foursquare",
  wikimedia: "Wikipedia & Commons",
};

const KIND_LABEL: Record<FailedItem["kind"], string> = {
  "place-coords": "Place · location",
  country: "Country · cover",
  city: "City · cover",
  place: "Place · cover",
};

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}

/** Settings → Background enrichment: what is still missing, today's provider usage, failures to fix by hand. */
export function EnrichmentSection() {
  const [status, setStatus] = useState<EnrichmentStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [running, startRunning] = useTransition();

  const refresh = useCallback(() => {
    startLoading(async () => {
      const res = await loadEnrichmentStatus();
      if (res.ok) {
        setStatus(res.data);
        setError(null);
      } else setError(res.error);
    });
  }, []);

  useEffect(refresh, [refresh]);

  const run = () =>
    startRunning(async () => {
      const res = await runEnrichmentNow();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const r = res.data;
      const parts = [`${r.geocoded} located`, `${r.covers} covers`];
      if (r.geocodeNotFound + r.coverNotFound) parts.push(`${r.geocodeNotFound + r.coverNotFound} not found`);
      if (r.geocodeErrors + r.coverErrors) parts.push(`${r.geocodeErrors + r.coverErrors} to retry`);
      toast.success(`Batch done: ${parts.join(", ")}.`);
      if (r.capped.length) toast.message(`Today's cap reached for ${r.capped.map((p) => PROVIDER_NAMES[p] ?? p).join(", ")}.`);
      refresh();
    });

  if (error) return <p className="text-sm text-muted">{error}</p>;
  if (!status) return <p className="text-sm text-muted">Loading…</p>;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Places without coordinates" value={status.placesMissingCoords} />
        <Stat label="Countries without a cover" value={status.coversMissing.countries} />
        <Stat label="Cities without a cover" value={status.coversMissing.cities} />
        <Stat label="Places without a cover" value={status.coversMissing.places} />
      </div>

      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Today&apos;s usage (UTC)</h3>
        {status.usage.map((u) => {
          const pct = Math.min(100, Math.round((u.today / u.daily) * 100));
          return (
            <div key={u.provider} className="grid grid-cols-[140px_1fr_auto] items-center gap-3 text-sm">
              <span>{PROVIDER_NAMES[u.provider] ?? u.provider}</span>
              <div className="h-2 overflow-hidden rounded-full bg-border" role="meter" aria-valuemin={0} aria-valuemax={u.daily} aria-valuenow={u.today} aria-label={`${PROVIDER_NAMES[u.provider]} calls today`}>
                <div className={cn("h-full rounded-full", pct >= 100 ? "bg-red-500" : "bg-accent")} style={{ width: `${pct}%` }} />
              </div>
              <span className="tabular-nums text-muted">
                {u.today.toLocaleString()} / {u.daily.toLocaleString()}
                {u.hourly !== null && ` · ${u.hour}/${u.hourly} this hour`}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={run} disabled={running}>
          <Play /> {running ? "Running… (up to a minute or two)" : "Run a batch now"}
        </Button>
        <Button variant="secondary" onClick={refresh} disabled={loading || running}>
          <RefreshCw /> Refresh
        </Button>
      </div>
      <p className="text-xs text-muted">Runs on its own every hour. Only empty values are filled: coordinates and covers you set yourself are never replaced.</p>

      {status.failed.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Needs a manual fix ({status.failed.length})</h3>
          <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {status.failed.map((f) => (
              <li key={`${f.kind}:${f.id}`} className="flex items-center justify-between gap-3 p-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{f.name}</div>
                  <div className="truncate text-xs text-muted">
                    {KIND_LABEL[f.kind]}
                    {f.reason ? ` — ${f.reason}` : ""}
                  </div>
                </div>
                <Link href={f.href} className="shrink-0 text-accent hover:underline">
                  Fix
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
