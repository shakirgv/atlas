"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { Award, Flag } from "lucide-react";
import Link from "next/link";
import { closestBadges, progressLabel, tierLabel, tierName, type BadgeState } from "@/lib/badges";
import { continentLabel, SEVEN_CONTINENTS, type Continent } from "@/lib/continents";
import { countryFlag, countryName } from "@/lib/countries";
import { fmtDate } from "@/lib/dates";
import type { FlagEntry, YearFilter } from "@/lib/stats";
import { cn } from "@/lib/utils";

import { NativeSelect } from "@/components/ui/input";
import { Progress, Segmented } from "@/components/ui/misc";

/** Tier metals: Bronze, Silver, Gold, Platinum. A plain badge uses the accent. */
const TIER_COLORS = ["#b0793f", "#8f9aa6", "#c9a227", "#5fa8c4"];

export function badgeColor(b: BadgeState) {
  if (!b.tier) return "var(--border)";
  return b.def.tiers.length > 1 ? TIER_COLORS[b.tier - 1]! : "var(--accent)";
}

/** One badge: icon, title, tier, a short description and either the date or the progress to the next tier. */
export function BadgeCard({ badge: b }: { badge: BadgeState }) {
  const t = useTranslations();
  const earned = b.tier > 0;
  const tier = tierName(b.def, b.tier);
  const nextTier = b.next !== null ? tierName(b.def, b.tier + 1) : null;
  return (
    <li className={cn("flex flex-col items-center gap-1.5 rounded-xl border border-border p-3 text-center", earned ? "bg-accent-soft/40" : "bg-surface-2")}>
      <span className={cn("grid size-11 place-items-center rounded-full", earned ? "text-white" : "text-muted")} style={{ background: badgeColor(b) }}>
        <b.def.icon className="size-5" />
      </span>
      <span className={cn("text-sm font-medium leading-tight", !earned && "text-muted")}>{b.def.title}</span>
      {tier && <span className="text-[11px] font-semibold uppercase" style={{ color: badgeColor(b) }}>{tierLabel(tier)}</span>}
      <span className="text-[11px] leading-snug text-muted">{b.def.description}</span>
      <span className="mt-auto flex w-full flex-col gap-1 pt-1">
        {b.next !== null && (
          <>
            <Progress value={b.progress * 100} color={earned ? badgeColor(b) : "var(--muted)"} />
            <span className="num text-[11px] text-muted">
              {b.def.tiers.length === 1 && b.next === 1 ? t("achievements.locked") : nextTier && earned ? t("achievements.progressToTier", { progress: progressLabel(b), tier: tierLabel(nextTier) }) : progressLabel(b)}
            </span>
          </>
        )}
        {earned && <span className="text-[11px] text-muted">{t(b.next === null ? "achievements.earnedOn" : "achievements.sinceDate", { date: fmtDate(b.tierDates[b.tier - 1]!) })}</span>}
      </span>
    </li>
  );
}

export function BadgeGrid({ badges }: { badges: BadgeState[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {badges.map((b) => (
        <BadgeCard key={b.def.id} badge={b} />
      ))}
    </ul>
  );
}

/** On /stats: the six badges closest to their next tier, and a link to the full collection. */
export function AchievementsCard({ badges, year, yearLabel }: { badges: BadgeState[]; year: YearFilter; yearLabel: string }) {
  const t = useTranslations();
  const earned = badges.filter((b) => b.tier > 0).length;
  const closest = closestBadges(badges);
  return (
    <section className="card p-5" aria-label={t("achievements.title")}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Award className="size-5 text-accent" /> {t("achievements.title")}
        </h2>
        <p className="text-sm text-muted">
          {t.rich(year === "all" ? "achievements.earnedCount" : "achievements.earnedCountYear", {
            earned,
            total: badges.length,
            year: yearLabel,
            link: (c) => (
              <Link href={achievementsHref(year)} className="font-medium text-accent hover:underline">
                {c}
              </Link>
            ),
          })}
        </p>
      </div>
      {closest.length ? <BadgeGrid badges={closest} /> : <p className="text-sm text-muted">{t("achievements.allComplete")}</p>}
    </section>
  );
}

export const achievementsHref = (year: YearFilter) => (year === "all" ? "/stats/achievements" : `/stats/achievements?year=${year}`);

type FlagFilter = "all" | "visited" | "planned";

export function FlagCollection({ flags }: { flags: FlagEntry[] }) {
  const t = useTranslations();
  const [status, setStatus] = useState<FlagFilter>("all");
  const [continent, setContinent] = useState<Continent | "all">("all");
  const shown = useMemo(() => flags.filter((f) => (continent === "all" || f.continent === continent) && (status === "all" || f.status === status)), [flags, status, continent]);
  const visited = flags.filter((f) => f.status === "visited").length;
  return (
    <section className="card p-5" aria-label={t("stats.flagCollection")}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Flag className="size-5 text-accent" /> {t("stats.flagCollection")}
          <span className="num text-sm font-normal text-muted">{visited} / 195</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect aria-label={t("common.continent")} value={continent} onChange={(e) => setContinent(e.target.value as Continent | "all")} className="w-44">
            <option value="all">{t("common.allContinents")}</option>
            {SEVEN_CONTINENTS.filter((c) => c !== "Antarctica").map((c) => (
              <option key={c} value={c}>
                {continentLabel(c)}
              </option>
            ))}
          </NativeSelect>
          <Segmented
            size="sm"
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: t("common.all") },
              { value: "visited", label: t("collections.statuses.visited") },
              { value: "planned", label: t("stats.planned") },
            ]}
          />
        </div>
      </div>
      {shown.length ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5">
          {shown.map((f) => {
            const label = `${countryName(f.code)}${f.status === "visited" ? ` · ${tr("units.visits", { count: f.visits })}` : f.status === "planned" ? " · planned" : ""}`;
            return (
              <li
                key={f.code}
                title={label}
                aria-label={label}
                className={cn(
                  "grid aspect-square place-items-center rounded-lg text-[26px] leading-none transition",
                  f.status === "visited" && "bg-visited-soft",
                  f.status === "planned" && "opacity-70 outline outline-2 -outline-offset-2 outline-planned",
                  f.status === "none" && "opacity-35 grayscale",
                )}
              >
                {countryFlag(f.code)}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("stats.noFlags")}</p>
      )}
    </section>
  );
}
