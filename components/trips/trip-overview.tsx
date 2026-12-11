"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Building2, CalendarDays, Flag, MapPin } from "lucide-react";
import { StatTile } from "@/components/common/stat-tile";
import { TripDialog } from "@/components/forms/trip-dialog";
import type { ClimateStop } from "@/lib/climate";
import type { CountryVM, MemoryVM } from "@/lib/data";
import type { RouteView } from "@/lib/route-view";
import type { TripProgress } from "@/lib/trip-progress";
import type { Trip } from "@/lib/types";
import { NextSteps } from "./next-steps";
import { BudgetWidget, CurrencyWidget, MemoriesWidget, NextBookingWidget, PackingWidget, WeatherWidget } from "./overview-widgets";
import { TripRouteSection } from "./trip-route-section";
import { JetLagCard } from "@/components/jetlag/jetlag-card";
import type { FlightLeg, SleepProfile } from "@/lib/jetlag-plan";

export type OverviewData = {
  stats: { cities: number; days: number; places: number; placesVisited: number };
  /** Null when the trip is over. */
  progress: TripProgress | null;
  budget: { total: number; spent: number; planned: number } | null;
  weather: { name: string; lat: number; lng: number; month: number } | null;
  currency: { base: string; code: string; rate: number; country: string } | null;
  booking: { title: string; when: string; code: string | null } | null;
  packing: { packed: number; total: number } | null;
  /** Null hides the widget. */
  memories: MemoryVM[] | null;
};

export function TripOverview({
  trip,
  route,
  countries,
  climateStops,
  data,
  jetlag,
}: {
  trip: Trip;
  route: RouteView;
  countries: CountryVM[];
  climateStops: Record<string, ClimateStop[]>;
  data: OverviewData;
  /** Flight legs, the sleep profile and the dates that have itinerary days, for the jet lag plan. */
  jetlag?: { legs: FlightLeg[]; missing: string[]; sleep: SleepProfile; dayDates: string[] };
}) {
  const t = useTranslations();
  const [editing, setEditing] = useState(false);
  const { stats } = data;
  const widgets = [
    data.progress && <NextSteps key="next" progress={data.progress} tripId={trip.id} onEditTrip={() => setEditing(true)} />,
    data.budget && <BudgetWidget key="budget" tripId={trip.id} {...data.budget} onSetTotal={() => setEditing(true)} />,
    data.weather && <WeatherWidget key="weather" {...data.weather} />,
    data.currency && <CurrencyWidget key="currency" {...data.currency} />,
    data.booking && <NextBookingWidget key="booking" tripId={trip.id} {...data.booking} />,
    data.packing && <PackingWidget key="packing" tripId={trip.id} {...data.packing} />,
    data.memories && <MemoriesWidget key="memories" tripId={trip.id} memories={data.memories} />,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile icon={Flag} label={t("common.countries")} value={route.stops.length} />
        <StatTile icon={Building2} label={t("common.cities")} value={stats.cities} tone="var(--visited)" />
        <StatTile icon={CalendarDays} label={t("trips.stats.daysPlanned")} value={stats.days} tone="var(--planned)" />
        <StatTile icon={MapPin} label={t("common.places")} value={stats.places} suffix={stats.places ? t("trips.stats.visitedCount", { count: stats.placesVisited }) : undefined} tone="var(--wishlist)" />
      </div>
      <TripRouteSection
        trip={trip}
        route={route}
        countries={countries}
        climateStops={climateStops}
        widgets={widgets}
      />
      {jetlag && <JetLagCard tripId={trip.id} {...jetlag} />}
      {editing && <TripDialog open onOpenChange={setEditing} trip={trip} />}
    </div>
  );
}
