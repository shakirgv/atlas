"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { Backpack, Plane, Plus, Route, Ticket, UtensilsCrossed } from "lucide-react";
import type { CountryVM } from "@/lib/data";
import { countdownLabel, daysBetween, fmtRange, todayIso } from "@/lib/dates";
import { Ring } from "@/components/charts/charts";
import { Cover } from "@/components/common/cover";
import { GeoStatusChip } from "@/components/common/status-chip";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/shell/workspace";

const PILL = "pointer-events-auto inline-flex h-9 items-center gap-1 rounded-full border border-white/25 bg-black/35 px-2.5 text-[13px] sm:gap-1.5 sm:px-3 sm:text-sm font-medium text-white backdrop-blur-md transition-colors hover:bg-white/25";

function PrepRing({ percent }: { percent: number }) {
  const t = useTranslations();
  return (
    <div role="img" aria-label={t("dashboard.nextStop.prepComplete", { percent })} className="relative grid size-16 shrink-0 place-items-center rounded-full bg-black/45 backdrop-blur-md">
      <span className="absolute inset-1">
        <Ring value={percent / 100} size={56} stroke={4} color="#fff" track="rgb(255 255 255 / 0.28)" />
      </span>
      <span className="relative text-center text-white">
        <span className="block text-[9px] uppercase leading-none tracking-wider text-white/80">{t("dashboard.nextStop.prep")}</span>
        <span className="num block text-[13px] font-semibold leading-tight">{percent}%</span>
      </span>
    </div>
  );
}

/** The trip card on the Dashboard. `toTry`: dishes of this country still on my must-try list (Food log). */
export function NextStopHero({ c, cityCount, prep, toTry = 0 }: { c: CountryVM | null; cityCount: number; prep: number | null; toTry?: number }) {
  const t = useTranslations();
  const ws = useWorkspace();
  if (!c) {
    return (
      <div className="card relative flex h-full min-h-[300px] flex-col justify-end overflow-hidden p-6">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_10%,var(--accent-soft),transparent_60%)]" />
        <p className="eyebrow relative">{t("dashboard.nextStop.eyebrow")}</p>
        <p className="relative mt-1 font-display text-[32px] font-semibold leading-tight">{t("dashboard.nextStop.emptyTitle")}</p>
        <p className="relative mt-1 max-w-md text-muted">{t("dashboard.nextStop.emptyDescription")}</p>
        <div className="relative mt-4">
          <Button onClick={() => ws.openQuickAdd("country")}>
            <Plus /> {t("common.addCountries")}
          </Button>
        </div>
      </div>
    );
  }
  const today = todayIso();
  const ongoing = c.display === "ongoing";
  const total = daysBetween(c.arrive_date, c.depart_date);
  const dayN = ongoing ? daysBetween(c.arrive_date, today) : 0;
  return (
    <div className="card card-hover group relative flex h-full min-h-[340px] flex-col justify-between gap-4 overflow-hidden p-5 sm:p-6">
      <Cover src={c.cover_url} alt={c.name} seed={c.code} eager className="!absolute inset-0">
        {/* Dark enough at both ends for white text over any photo. */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0.4)_0%,rgb(0_0_0/0.2)_18%,rgb(0_0_0/0.55)_40%,rgb(0_0_0/0.86)_100%)]" />
      </Cover>
      <Link href={`/countries/${c.id}`} aria-label={t("common.openNamed", { name: c.name })} className="absolute inset-0 z-[1] rounded-[var(--radius-card)]" />
      <div className="pointer-events-none relative z-[2] flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-black/40 px-3 text-xs font-medium uppercase tracking-wider text-white backdrop-blur-md">
            <Plane className="size-3.5" /> {ongoing ? t("dashboard.nextStop.youAreHere") : t("dashboard.nextStop.eyebrow")}
          </span>
          <GeoStatusChip status={c.display} onPhoto />
        </div>
        {prep !== null && <PrepRing percent={prep} />}
      </div>
      <div className="pointer-events-none relative z-[2] flex flex-col gap-4 text-white">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <h2 className="flex items-baseline gap-2.5 text-[36px] font-semibold leading-none sm:text-[48px]">
              <span aria-hidden className="shrink-0 text-[1em] leading-none">
                {c.flag}
              </span>
              <span className="min-w-0 break-words">{c.name}</span>
            </h2>
            <p className="mt-2 text-sm text-white/85">
              {fmtRange(c.arrive_date, c.depart_date)} · {tr("units.cities", { count: cityCount })}
            </p>
          </div>
          <div className="ml-auto shrink-0 text-right">
            {ongoing ? (
              <>
                <p className="num font-display text-[44px] font-semibold leading-none">
                  {dayN}
                  <span className="text-2xl text-white/70">/{total}</span>
                </p>
                <p className="text-sm text-white/85">
                  {t("dashboard.nextStop.dayOfIn", { day: dayN, total, country: c.name })}
                </p>
              </>
            ) : (
              <>
                <p className="num font-display text-[44px] font-semibold leading-none">{countdownLabel(c.arrive_date).replace(/^in /, "").replace(" days", "")}</p>
                <p className="text-sm text-white/85">{/^\d/.test(countdownLabel(c.arrive_date).replace(/^in /, "")) ? "days to go" : ""}</p>
              </>
            )}
          </div>
        </div>
        <nav aria-label={t("dashboard.nextStop.shortcuts")} className="flex flex-wrap gap-1.5 sm:gap-2">
          <Link href={`/itinerary?country=${c.id}`} className={PILL}>
            <Route className="size-4" /> {t("common.itinerary")}
          </Link>
          <Link href="/bookings" className={PILL}>
            <Ticket className="size-4" /> {t("common.bookings")}
          </Link>
          <Link href="/packing" className={PILL}>
            <Backpack className="size-4" /> {t("common.packing")}
          </Link>
          {toTry > 0 && (
            <Link href={`/food?country=${c.code}&status=to_try`} className={PILL}>
              <UtensilsCrossed className="size-4" /> {toTry === 1 ? "1 dish to try" : `${toTry} dishes to try`}
            </Link>
          )}
        </nav>
      </div>
    </div>
  );
}
