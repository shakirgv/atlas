"use client";
import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useWorkspace } from "@/components/shell/workspace";
import type { PageContext } from "@/lib/ai/context";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v: string | null | undefined) => (v && UUID.test(v) ? v : null);

/** Route, selected trip and the ids in view (from the path and query), with a readable label. */
export function usePageContext(): PageContext {
  const pathname = usePathname();
  const ws = useWorkspace();
  const [search, setSearch] = useState("");
  useEffect(() => {
    const read = () => setSearch(window.location.search);
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [pathname]);

  return useMemo(() => {
    const q = new URLSearchParams(search);
    const [, section, seg] = pathname.split("/");
    const ctx: PageContext = { route: pathname + (search || ""), tripId: ws.activeTripId };
    const trip = ws.trips.find((t) => t.id === ws.activeTripId);
    if (section === "trips" && id(seg)) ctx.tripId = id(seg);
    if (section === "cities" && id(seg)) ctx.cityId = id(seg);
    if (section === "countries" && id(seg)) ctx.tripCountryId = id(seg);
    if (q.get("country")) ctx.tripCountryId = id(q.get("country"));
    if (q.get("day")) ctx.dayId = id(q.get("day"));
    if (q.get("open") && section === "places") ctx.placeId = id(q.get("open"));
    const city = ctx.cityId ? ws.cities.find((c) => c.id === ctx.cityId) : null;
    const country = ctx.tripCountryId ? ws.countries.find((c) => c.id === ctx.tripCountryId) : city ? ws.countries.find((c) => c.id === city.trip_country_id) : null;
    if (country && !ctx.tripId) ctx.tripId = country.trip_id;
    const pageName = section ? tr("assistant.suggestions.pageName", { section, fallback: section[0]!.toUpperCase() + section.slice(1) }) : tr("nav.dashboard");
    const where = city?.name ?? (country ? `${country.flag} ${country.name}` : (trip?.title ?? null));
    ctx.label = `${section === "itinerary" && ctx.dayId ? tr("assistant.suggestions.dayLabel") : pageName}${where ? ` · ${where}` : ""}`;
    return ctx;
  }, [pathname, search, ws.activeTripId, ws.trips, ws.cities, ws.countries]);
}

/** Page-specific one-click prompts for the side panel. */
export function quickActionsFor(route: string): string[] {
  if (route.startsWith("/itinerary")) return [tr("assistant.suggestions.optimizeDay"), tr("assistant.suggestions.fillFreeTime")];
  if (route.startsWith("/cities/")) return [tr("assistant.suggestions.suggestPlaces")];
  if (route.startsWith("/budget")) return [tr("assistant.suggestions.whereSave")];
  if (route.startsWith("/packing")) return [tr("assistant.suggestions.whatMissing")];
  if (route.startsWith("/memories")) return [tr("assistant.suggestions.memoryDraft")];
  return [];
}

/** Starter prompts built from what's in Atlas. */
export function useSuggestions(): string[] {
  const ws = useWorkspace();
  return useMemo(() => {
    const trip = ws.trips.find((t) => t.id === ws.activeTripId) ?? ws.trips.find((t) => t.status !== "dreaming");
    const city = ws.cities[0];
    return [
      city ? tr("assistant.suggestions.planDay", { city: city.name }) : tr("assistant.suggestions.nextTrip"),
      tr("assistant.suggestions.overBudget"),
      tr("assistant.suggestions.packCold"),
      trip ? tr("assistant.suggestions.summarizeTrip", { trip: trip.title }) : tr("assistant.suggestions.lastTrip"),
    ];
  }, [ws.trips, ws.activeTripId, ws.cities]);
}
