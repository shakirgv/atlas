"use client";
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
}: {
  trip: Trip;
  route: RouteView;
  countries: CountryVM[];
  climateStops: Record<string, ClimateStop[]>;
  data: OverviewData;
}) {
  const [editing, setEditing] = useState(false);
  const { stats } = data;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile icon={Flag} label="Countries" value={route.stops.length} />
        <StatTile icon={Building2} label="Cities" value={stats.cities} tone="var(--visited)" />
        <StatTile icon={CalendarDays} label="Days planned" value={stats.days} tone="var(--planned)" />
        <StatTile icon={MapPin} label="Places" value={stats.places} suffix={stats.places ? `${stats.placesVisited} visited` : undefined} tone="var(--wishlist)" />
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
          <TripRouteSection trip={trip} route={route} countries={countries} climateStops={climateStops} />
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-4">
          {data.progress && <NextSteps progress={data.progress} tripId={trip.id} onEditTrip={() => setEditing(true)} />}
          {data.budget && <BudgetWidget tripId={trip.id} {...data.budget} onSetTotal={() => setEditing(true)} />}
          {data.weather && <WeatherWidget {...data.weather} />}
          {data.currency && <CurrencyWidget {...data.currency} />}
          {data.booking && <NextBookingWidget tripId={trip.id} {...data.booking} />}
          {data.packing && <PackingWidget tripId={trip.id} {...data.packing} />}
          {data.memories && <MemoriesWidget tripId={trip.id} memories={data.memories} />}
        </div>
      </div>
      {editing && <TripDialog open onOpenChange={setEditing} trip={trip} />}
    </div>
  );
}
