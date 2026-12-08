export const TRIP_TABS = ["overview", "itinerary", "bookings", "budget", "packing", "documents", "memories"] as const;
export type TripTab = (typeof TRIP_TABS)[number];

export const tripTab = (value: string | string[] | undefined): TripTab => TRIP_TABS.find((t) => t === value) ?? "overview";
