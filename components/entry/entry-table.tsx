"use client";
import { countryTabHref } from "@/lib/country-tabs";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, CircleAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { fmtDate, fmtRange } from "@/lib/dates";
import { entryDisplayStatus, needsAttention, passportWarningOf, requirementText, rowWarnings, type EntryRow } from "@/lib/entry";
import { pluralize } from "@/lib/plural";
import { FilterChip, Switch } from "@/components/ui/misc";
import { Tooltip } from "@/components/ui/tooltip";
import { EmptyState } from "@/components/common/empty-state";
import { EntryDisplayChip } from "./entry-chips";

type Filter = "all" | "attention" | "ready" | "to_apply" | "applied";

const FILTERS: { value: Filter; label: string; test: (r: EntryRow) => boolean }[] = [
  { value: "all", label: "All", test: () => true },
  { value: "attention", label: "Needs attention", test: needsAttention },
  { value: "ready", label: "Ready", test: (r) => entryDisplayStatus(r) === "ready" },
  { value: "to_apply", label: "To apply", test: (r) => r.status === "to_apply" },
  { value: "applied", label: "Applied", test: (r) => r.status === "applied" },
];

/** One banner per trip whose passport problem touches its countries, instead of a chip on every row. */
export function passportBanners(rows: EntryRow[]) {
  const byTrip = new Map<string, { title: string; label: string; hit: number; total: number }>();
  for (const r of rows) {
    const key = r.tripId || r.tripTitle;
    const entry = byTrip.get(key) ?? { title: r.tripTitle, label: "", hit: 0, total: 0 };
    entry.total++;
    const w = passportWarningOf(r);
    if (w) {
      entry.hit++;
      entry.label ||= w.label;
    }
    byTrip.set(key, entry);
  }
  return [...byTrip.entries()]
    .filter(([, v]) => v.hit > 0)
    .map(([key, v]) => {
      const affects = v.hit === v.total && v.total > 1 ? `affects all ${pluralize(v.hit, "country")}` : `affects ${pluralize(v.hit, "country")}`;
      const what = /before|during/i.test(v.label) ? `Your passport expires before ${v.title} ends` : `Your passport falls short of a recorded validity rule on ${v.title}`;
      return { key, text: `${what}: ${affects}` };
    });
}

/** Documents tab "Visas & entry": every trip country, most urgent first (the order comes from `entryOverview`). */
export function EntryTable({ rows: allRows, showTrip }: { rows: EntryRow[]; showTrip?: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [withDream, setWithDream] = useState(false);
  const rows = useMemo(() => (withDream ? allRows : allRows.filter((r) => !r.dream)), [allRows, withDream]);
  const dreamCount = allRows.filter((r) => r.dream).length;
  const banners = useMemo(() => passportBanners(rows), [rows]);

  if (!allRows.length) {
    return <EmptyState icon={ShieldCheck} title="No countries yet" description="Add countries to a trip to track what you need to enter each one." />;
  }
  const active = FILTERS.find((f) => f.value === filter)!;
  const visible = rows.filter(active.test);
  return (
    <div className="flex flex-col gap-4">
      {banners.map((b) => (
        <div key={b.key} role="alert" className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" />
          <p className="font-medium">{b.text}</p>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="group" aria-label="Filter countries">
          {FILTERS.map((f) => (
            <FilterChip key={f.value} active={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label} <span className="num text-xs opacity-60">{rows.filter(f.test).length}</span>
            </FilterChip>
          ))}
        </div>
        {dreamCount > 0 && (
          <label className="flex items-center gap-2 text-sm text-muted">
            <Switch checked={withDream} onCheckedChange={setWithDream} aria-label="Include dream trips" />
            Include dream trips <span className="num text-xs opacity-60">{dreamCount}</span>
          </label>
        )}
      </div>
      {visible.length ? (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="hidden border-b border-border text-left text-xs text-muted md:table-header-group">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Country</th>
                <th scope="col" className="px-2 py-2.5 font-medium">Dates</th>
                <th scope="col" className="px-2 py-2.5 font-medium">Requirement</th>
                <th scope="col" className="px-2 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-2 py-2.5 font-medium">Verified</th>
                <th scope="col" className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((r) => (
                <EntryTableRow key={r.tripCountryId} r={r} showTrip={showTrip} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-xl bg-surface-2 px-4 py-8 text-center text-sm text-muted">Nothing matches this filter.</p>
      )}
    </div>
  );
}

export function EntryTableRow({ r, showTrip }: { r: EntryRow; showTrip?: boolean }) {
  const display = entryDisplayStatus(r);
  const passport = passportWarningOf(r);
  const first = display === "attention" ? rowWarnings(r).find((w) => w.level !== "info") : null;
  return (
    <tr className="relative flex flex-col gap-1.5 px-4 py-3 hover:bg-ink/[0.03] md:table-row md:p-0 dark:hover:bg-white/[0.03]">
      <td className="md:px-4 md:py-3">
        <span className="flex items-center gap-2.5 font-medium">
          <Link href={countryTabHref(r.tripCountryId, "entry")} className="flex min-w-0 items-center gap-2.5 after:absolute after:inset-0">
            <span className="text-xl leading-none">{r.flag}</span>
            <span className="min-w-0">
              <span className="block truncate">{r.name}</span>
              {showTrip && <span className="block truncate text-xs font-normal text-muted">{r.tripTitle}</span>}
            </span>
          </Link>
          {passport && (
            <Tooltip content={passport.label}>
              <span tabIndex={0} className="relative z-10 rounded text-danger outline-none focus-visible:ring-2 focus-visible:ring-accent">
                <TriangleAlert className="size-4" aria-hidden />
                <span className="sr-only">{passport.label}</span>
              </span>
            </Tooltip>
          )}
        </span>
      </td>
      <td className="text-xs text-muted md:px-2 md:py-3 md:text-sm md:text-ink">{fmtRange(r.arrive, r.depart)}</td>
      <td className="text-xs text-muted md:px-2 md:py-3 md:text-sm md:text-ink">{requirementText(r)}</td>
      <td className="md:px-2 md:py-3">
        <span className="flex flex-col items-start gap-0.5">
          <EntryDisplayChip status={display} />
          {first && <span className="text-xs text-muted">{first.label}</span>}
        </span>
      </td>
      <td className="text-xs text-muted md:px-2 md:py-3">
        <span className="md:hidden">Verified </span>
        {r.lastVerified ? fmtDate(r.lastVerified) : "never"}
      </td>
      <td className="absolute right-3 top-3 md:static md:pr-3">
        <ChevronRight className="size-4 text-muted" />
      </td>
    </tr>
  );
}
