"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Award } from "lucide-react";
import { BADGE_CATEGORIES, badgeCategoryLabel, tierLabel, badgeStates, recentlyEarned, sortByProgress, type BadgeCategory } from "@/lib/badges";
import { buildModel, statsYears, type StatsInput, type YearFilter } from "@/lib/stats";
import { fmtDate } from "@/lib/dates";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition } from "@/components/common/motion";
import { Ring } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/misc";
import { BadgeGrid, badgeColor } from "./stats-collection";
import { useYearParam, YearFilterControl } from "./year-filter";

type Tab = "All" | BadgeCategory;
type Status = "all" | "earned" | "locked";

/** /stats/achievements: the whole collection, with category tabs, an Earned / Locked filter and recent unlocks. */
export function AchievementsView({ input, initialYear }: { input: StatsInput; initialYear: YearFilter }) {
  const t = useTranslations();
  const model = useMemo(() => buildModel(input), [input]);
  const years = useMemo(() => statsYears(model), [model]);
  const [year, setYear] = useYearParam(initialYear);
  const [tab, setTab] = useState<Tab>("All");
  const [status, setStatus] = useState<Status>("all");
  const badges = useMemo(() => badgeStates(model, year), [model, year]);
  const recent = useMemo(() => recentlyEarned(badges), [badges]);

  const earned = badges.filter((b) => b.tier > 0).length;
  const yearLabel = year === "all" ? tr("common.allTime") : String(year);
  const shown = useMemo(() => {
    const own = badges.filter((b) => (tab === "All" || b.def.category === tab) && (status === "all" || (status === "earned" ? b.tier > 0 : b.tier === 0)));
    // Earned first (newest tier first), then locked by how close they are.
    const done = own.filter((b) => b.tier > 0).sort((a, b) => (b.tierDates[b.tier - 1] ?? "").localeCompare(a.tierDates[a.tier - 1] ?? ""));
    return status === "locked" ? sortByProgress(own) : [...done, ...sortByProgress(own.filter((b) => b.tier === 0))];
  }, [badges, tab, status]);

  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("nav.travelStats")}
        title={t("achievements.title")}
        description={year === "all" ? t("achievements.subtitle") : t("achievements.subtitleYear", { year })}
        actions={
          <Button variant="secondary" asChild>
            <Link href={year === "all" ? "/stats" : `/stats?year=${year}`}>
              <ArrowLeft /> {t("nav.travelStats")}
            </Link>
          </Button>
        }
      />
      <YearFilterControl years={years} value={year} onChange={setYear} />

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="card flex items-center gap-5 p-6 lg:col-span-4" aria-label={t("achievements.overall")}>
          <div className="relative shrink-0">
            <Ring value={badges.length ? earned / badges.length : 0} size={120} stroke={12} color="var(--accent)" />
            <div className="absolute inset-0 grid place-items-center">
              <p className="num font-display text-2xl font-semibold">
                {earned}
                <span className="text-sm text-muted"> / {badges.length}</span>
              </p>
            </div>
          </div>
          <div>
            <p className="eyebrow">{t("achievements.earned")}</p>
            <p className="text-sm text-muted">
              {year === "all" ? t("achievements.summary", { earned, total: badges.length }) : t("achievements.summaryYear", { earned, total: badges.length, year: yearLabel })}
            </p>
          </div>
        </section>
        <section className="card p-5 lg:col-span-8" aria-label={t("achievements.recentlyEarned")}>
          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
            <Award className="size-5 text-accent" /> {t("achievements.recentlyEarned")}
          </h2>
          {recent.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {recent.map((e) => {
                const b = badges.find((x) => x.def.id === e.def.id)!;
                return (
                  <li key={`${e.def.id}-${e.tier}`} className="flex items-center gap-3 rounded-xl border border-border p-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full text-white" style={{ background: badgeColor({ ...b, tier: e.tier }) }}>
                      <e.def.icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {e.def.title}
                        {e.tierName ? ` · ${tierLabel(e.tierName)}` : ""}
                      </span>
                      <span className="block text-xs text-muted">{fmtDate(e.date)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t("achievements.nothingEarned")}</p>
          )}
        </section>
      </div>

      <section className="card p-5" aria-label={t("achievements.collection")}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <Segmented size="sm" value={tab} onChange={setTab} options={(["All", ...BADGE_CATEGORIES] as Tab[]).map((c) => ({ value: c, label: c === "All" ? t("common.all") : badgeCategoryLabel(c) }))} />
          </div>
          <Segmented
            size="sm"
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: t("common.all") },
              { value: "earned", label: t("achievements.earned") },
              { value: "locked", label: t("achievements.locked") },
            ]}
          />
        </div>
        {shown.length ? <BadgeGrid badges={shown} /> : <p className="text-sm text-muted">{t("achievements.noMatch")}</p>}
      </section>
    </PageTransition>
  );
}
