"use client";
import type { ComponentProps } from "react";
import { useSearchParams } from "next/navigation";
import { Dashboard } from "@/components/dashboard/dashboard";
import { WorkspaceProvider } from "@/components/shell/workspace";
import { ConfirmProvider } from "@/components/ui/confirm";
import { TooltipProvider } from "@/components/ui/tooltip";
import { goodToKnow } from "@/lib/good-to-know";

type Props = ComponentProps<typeof Dashboard>;

const swatch = (color: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="${color}"/></svg>`)}`;

const entry = (key: string, type: string, time: string | null, title: string, more: Partial<Props["upcomingDays"][number]["entries"][number]> = {}) => ({
  key,
  type,
  time,
  title,
  done: false,
  badge: null,
  isCheckout: false,
  isStay: false,
  stopId: key,
  bookingId: null,
  ...more,
});

const stats = (more: Partial<NonNullable<Props["stats"]["trip"]>> = {}) => ({ visited: 0, planned: 2, cities: 4, daysOnRoad: 12, placesVisited: 0, places: 17, photos: 17, photosInMemories: 0, spent: 240, budgeted: 3000, ...more });

const BASE = {
  displayName: "Traveller",
  baseCurrency: "AZN",
  activeTrip: { title: "Steppe and cities" } as Props["activeTrip"],
  hasTrips: true,
  nextStop: { id: "kz", code: "KZ", name: "Kazakhstan", flag: "🇰🇿", display: "planned", arrive_date: "2027-03-18", depart_date: "2027-03-23", cover_url: swatch("#e9eef3") } as Props["nextStop"],
  nextStopCityCount: 2,
  stats: { trip: stats(), all: stats({ visited: 6, planned: 3, cities: 21, daysOnRoad: 84, placesVisited: 48, places: 120, photos: 640, photosInMemories: 212, spent: 8400, budgeted: 12500 }) },
  budget: {
    totalBudget: 3000,
    planned: 2880,
    spent: 240,
    remaining: 2760,
    afterEstimates: 120,
    avgPerDay: 0,
    remainingPerDay: 230,
    daysElapsed: 0,
    daysRemaining: 12,
    byCategory: [
      { category: "flights", actual: 0, planned: 920 },
      { category: "accommodation", actual: 0, planned: 840 },
      { category: "food", actual: 0, planned: 520 },
      { category: "transport", actual: 40, planned: 180 },
      { category: "activities", actual: 200, planned: 300 },
      { category: "other", actual: 0, planned: 120 },
    ],
    byCountry: [],
    cumulative: [],
  } as unknown as Props["budget"],
  budgetExtras: { local: { code: "KZT", rate: 308.4 }, daily: { perDay: 103.33, fixed: 1760, days: 12, short: false }, quick: { tripId: "t", tripCountryId: null, title: "Steppe and cities" }, tripLabel: null },
  cash: { onHand: 412.5, fees: 8.3 },
  map: {
    states: { KZ: { status: "planned" }, RU: { status: "planned" } } as Props["map"]["states"],
    routes: [
      [
        { id: "home", code: "", lat: 40.41, lng: 49.87, name: "Baku", home: true },
        { id: "ast", code: "KZ", lat: 51.17, lng: 71.45, name: "Astana", mode: "flight" },
        { id: "alm", code: "KZ", lat: 43.24, lng: 76.89, name: "Almaty", mode: "train", minor: true },
        { id: "mow", code: "RU", lat: 55.76, lng: 37.62, name: "Moscow", mode: "flight" },
      ],
    ],
    cities: [],
  },
  upcomingDays: [
    {
      date: "2027-03-18",
      href: "/itinerary",
      flags: "🇰🇿",
      title: "Astana",
      entries: [entry("f", "flight", "09:00", "Flight Baku → Astana", { badge: "confirmed" }), entry("h", "hotel", "15:00", "Hotel check-in", { badge: "booked", isStay: true }), entry("d", "food", "19:30", "Dinner on the left bank of the Ishim river")],
    },
  ],
  memories: [],
  strip: { tripId: "t", date: "2027-03-18", photos: ["#d9774a", "#7c8db5", "#6b9080", "#b56576", "#e9c46a", "#457b9d"].map((c, i) => ({ id: String(i), thumbUrl: swatch(c), caption: null })) },
  alerts: [
    { id: "passport-missing", level: "warning", kind: "passport", title: "No passport expiry saved", detail: "Add your passport so Atlas can check it covers the trip.", href: "/", action: "Add passport" },
    { id: "unbooked", level: "warning", kind: "booking", title: "2 flights or hotels aren't confirmed", detail: "Almaty hotel, Flight Astana → Moscow", href: "/" },
    { id: "buffer", level: "warning", kind: "budget", title: "Almost no budget buffer", detail: "Estimates are 96% of the budget. Buffer: AZN 120.00.", href: "/" },
    { id: "packing", level: "info", kind: "packing", title: "Packing not started", detail: "You leave in 100 days.", href: "/" },
  ] as Props["alerts"],
  prep: 23,
  countdown: { tripId: "t", departure: "2027-03-18", today: "2027-03-05", done: ["insurance"] },
  coldCheck: null,
  setup: { missingHome: false, missingPassport: false },
  closing: null,
  destination: {
    name: "Astana",
    tz: "Asia/Almaty",
    arrive: "2027-03-18",
    isHome: false,
    weather: { name: "Astana", lat: 51.17, lng: 71.45, arrive: "2027-03-18", depart: "2027-03-23", forecastDue: false, focusDate: "2027-03-18" },
    facts: goodToKnow({ code: "KZ", date: "2027-03-18", lat: 51.17, lng: 71.45, tz: "Asia/Almaty", override: null, rates: { AZN: 1, KZT: 308.4 } }),
  },
  onThisDay: [] as Props["onThisDay"],
  recap: { year: 2026, kind: "travelled", prominent: false },
  today: "2026-12-08",
  languages: [{ code: "ru", name: "Russian", learned: 12, phraseCount: 40, dueToday: 8, newAvailable: 10, minutesToday: 0, goalMinutes: 5, goal: { target: 50, departure: "2027-03-18", tripTitle: "Steppe and cities", startedOn: "2026-12-01" } }],
} satisfies Props;

const WORKSPACE = {
  userId: "u",
  email: null,
  settings: null,
  baseCurrency: "AZN",
  displayName: "Traveller",
  trips: [],
  activeTripId: null,
  isAll: false,
  countries: [],
  cities: [],
  vault: { hasPin: false, unlocked: false, pinLength: null, lockedUntil: null },
  sharingEnabled: false,
  openQuickAdd: () => {},
  openPalette: () => {},
};

/** `?state=rich` adds On this day and a prominent recap; `?state=home` makes Baku the next destination; `?state=empty` hides every optional tile. */
export function DashboardPreview() {
  const state = useSearchParams().get("state");
  const props: Props =
    state === "rich"
      ? {
          ...BASE,
          recap: { year: 2026, kind: "travelled", prominent: true },
          onThisDay: [
            { kind: "memory", id: "m", date: "2025-11-02", yearsAgo: 1, title: "First evening on the Bosphorus", place: "Istanbul", thumbUrl: swatch("#d9774a") },
            { kind: "photo", id: "p", date: "2023-11-03", yearsAgo: 3, title: "Trevi at dusk", place: "Rome", thumbUrl: swatch("#7c8db5"), url: swatch("#7c8db5"), caption: "Trevi at dusk" },
          ],
        }
      : state === "empty"
        ? { ...BASE, cash: null, recap: null, alerts: [], destination: null, countdown: null, prep: null, strip: null, upcomingDays: [], nextStop: null }
        : state === "home"
          ? { ...BASE, destination: { name: "Baku", tz: "Asia/Baku", arrive: "2026-11-21", isHome: true, weather: { name: "Baku", lat: 40.41, lng: 49.87, arrive: "2026-11-21", depart: null, forecastDue: false, focusDate: "2026-11-21" }, facts: null } }
          : BASE;
  return (
    <TooltipProvider>
      <ConfirmProvider>
        <WorkspaceProvider value={WORKSPACE}>
          <main className="mx-auto max-w-[1280px] p-4 md:p-8">
            <Dashboard {...props} />
          </main>
        </WorkspaceProvider>
      </ConfirmProvider>
    </TooltipProvider>
  );
}
