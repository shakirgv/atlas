"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { ExpiryNotifier } from "@/components/documents/expiry-notifier";
import type { ExpiryWatch } from "@/lib/expiry-notices";
import { CheckInNotifier, type CheckInWatch } from "@/components/bookings/check-in-notifier";
import { PackingReminderNotifier } from "@/components/packing/packing-notifier";
import type { PackingReminder } from "@/lib/packing-reminders";
import Link from "next/link";
import { useMemo } from "react";
import { HOME_CITY } from "@/lib/next-destination";
import { ArrowRight, BarChart3, Earth, Plus, Sparkles } from "lucide-react";
import type { BudgetSummary } from "@/lib/budget";
import type { Alert } from "@/lib/alerts";
import type { CountryVM, MemoryVM } from "@/lib/data";
import type { Trip } from "@/lib/types";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { PageTransition, Stagger, StaggerItem } from "@/components/common/motion";
import type { MapCity, MapCountryState, RoutePoint } from "@/components/map/world-map";
import { StaticMap } from "@/components/map/static-map";
import { Button } from "@/components/ui/button";
import { SetupBanner } from "@/components/common/setup-banner";
import { ClosingPrompt, type ClosingCountry } from "@/components/countries/closing-notes";
import { NextDestinationCard, type NextDestinationData } from "./next-destination-card";
import { OnThisDay } from "./on-this-day";
import { DailyPrompt } from "@/components/memories/daily-prompt";
import type { PromptDay } from "@/lib/memory-prompt";
import { BudgetCard, type BudgetExtras } from "./budget-card";
import { VisitPrompt } from "@/components/places/place-bits";
import { HeadsUp, type Countdown } from "./heads-up";
import { NextStopHero } from "./next-stop-hero";
import type { WeatherStop } from "./weather-tile";
import { UpNext, type UpDay } from "./up-next";
import { RecentMemories, type PhotoStrip } from "./recent-memories";
import { StatGrid } from "./stat-grid";
import type { Stats } from "@/lib/dashboard-stats";
import { LanguageGoalCards, type DashboardLanguage } from "./language-card";
import type { OnThisDayItem } from "@/lib/recap";
import { useWorkspace } from "@/components/shell/workspace";
import { useQuietHours } from "@/components/common/use-quiet-hours";
import { JetLagNotifier } from "@/components/jetlag/jetlag-notifier";
import { WorldClocksCard } from "@/components/clocks/world-clocks";
import type { JetLagReminder } from "@/lib/jetlag-legs";
import type { Prefs } from "@/lib/prefs";

/** Stable empty list, so a muted notifier doesn't re-run its effect. */
const NONE: never[] = [];


function greeting() {
  const h = new Date().getHours();
  return h < 5 ? tr("dashboard.greetingNight") : h < 12 ? tr("dashboard.greetingMorning") : h < 18 ? tr("dashboard.greetingAfternoon") : tr("dashboard.greetingEvening");
}

export function Dashboard({
  displayName,
  baseCurrency,
  activeTrip,
  hasTrips,
  nextStop,
  nextStopCityCount,
  nextStopToTry = 0,
  stats,
  budget,
  cash,
  map,
  upcomingDays,
  memories,
  strip,
  onThisDay,
  promptDays,
  recap,
  alerts,
  prep,
  budgetExtras,
  countdown,
  coldCheck,
  setup,
  closing,
  visitChecks = [],
  destination,
  languages,
  today,
  checkIns = [],
  packingReminders = [],
  jetlagReminder = null,
  expiries = [],
  notify,
}: {
  /** Settings → Notifications and the daily prompt time: which browser notifications may go out, and when. */
  notify?: { notify: Prefs["notify"]; quiet: Prefs["quiet"]; zone: string | null; memoryPromptTime: string | null };
  /** Flights whose online check-in opens soon, for the opt-in browser notification. */
  checkIns?: CheckInWatch[];
  /** Documents within 90 days of expiry, for the 90/30/7-day browser notifications. */
  expiries?: ExpiryWatch[];
  /** Packing reminders of the trip on screen, for browser notifications. */
  packingReminders?: PackingReminder[];
  /** Today's jet lag step, for its browser notification. */
  jetlagReminder?: JetLagReminder | null;
  displayName: string;
  baseCurrency: string;
  activeTrip: Trip | null;
  hasTrips: boolean;
  nextStop: CountryVM | null;
  nextStopCityCount: number;
  /** Dishes of the next stop's country still to try (Food log). */
  nextStopToTry?: number;
  stats: { trip: Stats | null; all: Stats };
  budget: BudgetSummary;
  cash: { onHand: number; fees: number } | null;
  map: { states: Record<string, MapCountryState>; routes: RoutePoint[][]; cities: MapCity[] };
  upcomingDays: UpDay[];
  memories: MemoryVM[];
  strip: PhotoStrip | null;
  onThisDay: OnThisDayItem[];
  /** Trip days for "How was Day 3?"; the card decides in the browser whether it's 19:00 yet. */
  promptDays?: PromptDay[];
  recap: { year: number; kind: "travelled" | "planning"; prominent: boolean } | null;
  alerts: Alert[];
  prep: number | null;
  budgetExtras: BudgetExtras;
  countdown: Countdown | null;
  /** The destination whose weather the heads-up list checks for frost. */
  coldCheck: WeatherStop | null;
  setup: { missingHome: boolean; missingPassport: boolean };
  /** Planned places whose day has passed: "Did you visit it?". */
  visitChecks?: { place: { id: string; name: string }; day: { dayId: string; dayNumber: number; date: string | null } }[];
  closing: { country: ClosingCountry; places: { name: string; status: string }[]; hotels: string[] } | null;
  destination: NextDestinationData | null;
  languages: DashboardLanguage[];
  today: string;
}) {
  const t = useTranslations();
  const ws = useWorkspace();
  const quiet = useQuietHours(notify?.quiet, notify?.zone ?? null);
  const first = displayName.split(" ")[0];
  // The trip's stops and cities, plus home.
  const mapFocus = useMemo(() => [...map.routes.flat().filter((p) => !p.home), ...map.cities, HOME_CITY], [map.routes, map.cities]);

  if (!hasTrips) {
    return (
      <PageTransition className="flex flex-col gap-6">
        <div>
          <p className="eyebrow">{fmtDate(new Date(), "EEEE, dd MMMM")}</p>
          <h1 className="mt-1 text-[36px] font-semibold sm:text-[44px]">
            {greeting()}
            {first ? `, ${first}` : ""}.
          </h1>
        </div>
        <EmptyState
          icon={Earth}
          title={t("dashboard.empty.title")}
          description={t("dashboard.empty.description")}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => ws.openQuickAdd("trip")}>
                <Plus /> {t("dashboard.empty.action")}
              </Button>
              <Button variant="secondary" asChild>
                <Link href="/settings/data#sample">{t("dashboard.empty.loadSample")}</Link>
              </Button>
            </div>
          }
        />
      </PageTransition>
    );
  }

  return (
    <PageTransition className="flex flex-col gap-5">
      <CheckInNotifier flights={quiet || notify?.notify.checkin.on === false ? NONE : checkIns} />
      <ExpiryNotifier documents={quiet || notify?.notify.document_expiry.on === false ? NONE : expiries} today={today} steps={notify?.notify.document_expiry.leads} />
      <PackingReminderNotifier reminders={quiet || notify?.notify.packing.on === false ? NONE : packingReminders} />
      <JetLagNotifier reminder={quiet || notify?.notify.jetlag.on === false ? null : jetlagReminder} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{fmtDate(new Date(), "EEEE, dd MMMM")}{activeTrip ? ` · ${activeTrip.title}` : ` · ${tr("common.allTrips")}`}</p>
          <h1 className="mt-1 text-[34px] font-semibold sm:text-[44px]">
            {greeting()}
            {first ? `, ${first}` : ""}.
          </h1>
        </div>
        {recap && (
          <div className="flex shrink-0 gap-1 self-start sm:self-auto">
            {!recap.prominent && (
              <Button variant="ghost" size="sm" asChild className="h-9">
                <Link href={`/recap/${recap.year}`}>
                  <Sparkles className="!size-3.5 text-accent" /> {t("dashboard.recapCard.recapLink", { year: recap.year })}
                </Link>
              </Button>
            )}
            <Button variant="ghost" size="sm" asChild className="h-9">
              <Link href={`/stats?year=${recap.year}`}>
                <BarChart3 className="!size-3.5 text-accent" /> {t("dashboard.recapCard.statsLink", { year: recap.year })}
              </Link>
            </Button>
          </div>
        )}
      </div>

      <SetupBanner {...setup} />
      {visitChecks.length > 0 && (
        <div className="mb-4 grid gap-3 md:grid-cols-2" data-testid="visit-checks">
          {visitChecks.map((v) => (
            <VisitPrompt key={`${v.place.id}-${v.day.dayId}`} place={v.place} day={v.day} />
          ))}
        </div>
      )}
      {closing && <ClosingPrompt key={closing.country.id} {...closing} />}
      <LanguageGoalCards items={languages} today={today} />

      {recap?.prominent && (
        <Link href={`/recap/${recap.year}`} className="card card-hover flex items-center gap-4 overflow-hidden bg-ink p-5 text-bg">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent text-white">
            <Sparkles className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-2xl font-semibold leading-tight">{t("dashboard.recapCard.title", { year: recap.year })}</span>
            <span className="block text-sm opacity-80">{recap.kind === "planning" ? t("dashboard.recapCard.descriptionPlanning") : t("dashboard.recapCard.description")}</span>
          </span>
          <ArrowRight className="size-5 shrink-0" />
        </Link>
      )}

      <DailyPrompt days={promptDays ?? []} at={notify ? notify.memoryPromptTime : undefined} />

      <Stagger className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12">
        <StaggerItem className="md:col-span-2 lg:col-span-7">
          <NextStopHero c={nextStop} cityCount={nextStopCityCount} prep={prep} toTry={nextStopToTry} />
        </StaggerItem>
        <StaggerItem className="md:col-span-2 lg:col-span-5">
          <StatGrid trip={stats.trip} all={stats.all} currency={baseCurrency} />
        </StaggerItem>

        <StaggerItem className="md:col-span-2 lg:col-span-8">
          <section className="card relative h-full min-h-[300px] overflow-hidden" aria-label={t("dashboard.map.title")}>
            <div className="absolute left-5 top-4 z-10">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <Earth className="size-5 text-accent" /> {t("dashboard.map.eyebrow")}
              </h2>
            </div>
            <Link href="/map" className="absolute right-4 top-4 z-10 flex items-center gap-1 rounded-full bg-surface/85 px-3 py-1.5 text-sm font-medium text-accent backdrop-blur">
              {t("dashboard.map.openMap")} <ArrowRight className="size-4" />
            </Link>
            <Link href="/map" aria-label={t("dashboard.map.openWorldMap")} className="relative block h-full min-h-[300px] bg-ocean">
              <StaticMap
                label={t("map.worldLabel")}
                states={map.states}
                layers={{ dream: false }}
                routes={map.routes}
                dots={map.routes.flat().flatMap((p) => (p.ret ? [] : [{ lat: p.lat, lng: p.lng, kind: p.home ? ("home" as const) : p.minor ? ("minor" as const) : ("stop" as const) }]))}
                fit={mapFocus}
                maxZoom={4}
                className="!absolute inset-x-0 bottom-0 top-12"
              />
            </Link>
          </section>
        </StaggerItem>

        <StaggerItem className="flex flex-col gap-4 md:col-span-2 lg:col-span-4">
          <NextDestinationCard destination={destination} />
          <WorldClocksCard />
        </StaggerItem>

        <StaggerItem className="md:col-span-1 lg:col-span-4">
          <UpNext days={upcomingDays} />
        </StaggerItem>

        <StaggerItem className="md:col-span-1 lg:col-span-4">
          <BudgetCard budget={budget} currency={baseCurrency} cash={cash} extras={budgetExtras} />
        </StaggerItem>

        <StaggerItem className="md:col-span-2 lg:col-span-4">
          <HeadsUp alerts={alerts} weather={coldCheck} countdown={countdown} />
        </StaggerItem>

        {onThisDay.length > 0 && (
          <StaggerItem className="md:col-span-2 lg:col-span-4">
            <OnThisDay items={onThisDay} />
          </StaggerItem>
        )}

        <StaggerItem className={cn("md:col-span-2", onThisDay.length ? "lg:col-span-8" : "lg:col-span-12")}>
          <RecentMemories memories={memories} strip={strip} />
        </StaggerItem>
      </Stagger>
    </PageTransition>
  );
}
