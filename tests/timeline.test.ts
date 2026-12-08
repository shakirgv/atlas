import { describe, expect, it } from "vitest";
import { dayTimeline, type TimelineBooking, type TimelineDay, type TimelineStop } from "@/lib/timeline";

const DATE = "2027-03-18";
const days: TimelineDay[] = [{ id: "d", date: DATE, city_id: "ast" }];
const cityName = (id: string | null) => (id === "ast" ? "Astana" : id === "msk" ? "Moscow" : null);

const stop = (id: string, title: string, type: string, start_time: string | null, order_index = 0): TimelineStop => ({ id, day_id: "d", title, type, start_time, done: false, order_index });
const booking = (id: string, type: string, title: string, start: string | null, patch: Partial<TimelineBooking> = {}): TimelineBooking => ({ id, type, title, from_label: null, to_label: null, start_at: start, end_at: null, confirmation_no: null, status: "booked", city_id: null, ...patch });

const run = (stops: TimelineStop[], bookings: TimelineBooking[]) => dayTimeline({ date: DATE, days, stops, bookings, cityName });

describe("dayTimeline", () => {
  it("shows a booked flight and hotel once each", () => {
    const out = run(
      [stop("a", "Baku → Astana", "transport", "09:00:00"), stop("b", "Astana hotel", "stay", "14:00:00", 1)],
      [booking("f", "flight", "Flight Baku → Astana", `${DATE}T09:00:00+00:00`, { confirmation_no: "QX4H8T" }), booking("h", "hotel", "Hotel check-in", `${DATE}T15:00:00+00:00`, { city_id: "ast" })],
    );
    expect(out.map((e) => [e.time, e.title, e.badge])).toEqual([
      ["09:00", "Flight Baku → Astana", "confirmed"],
      ["15:00", "Hotel check-in", "booked"],
    ]);
  });

  it("matches airport codes only at the same minute", () => {
    const flight = booking("f", "flight", "AZAL J2 8015", `${DATE}T09:00:00`, { from_label: "GYD", to_label: "NQZ" });
    expect(run([stop("a", "Baku → Astana", "transport", "09:00")], [flight])).toHaveLength(1);
    expect(run([stop("a", "Baku → Astana", "transport", "09:30")], [flight])).toHaveLength(2);
  });

  it("keeps different events apart", () => {
    const flight = booking("f", "flight", "Flight Baku → Astana", `${DATE}T09:00:00`);
    expect(run([stop("a", "Baku → Moscow", "transport", "09:00")], [flight])).toHaveLength(2);
    expect(run([stop("a", "Taxi to Baku airport", "transport", "08:00")], [flight])).toHaveLength(2);
    expect(run([stop("a", "Hilton", "stay", "15:00")], [booking("h", "hotel", "Marriott", `${DATE}T15:00:00`)])).toHaveLength(2);
  });

  it("puts all-day items first and the new stay after the check-out", () => {
    const out = run(
      [stop("n", "Astana hotel", "stay", null), stop("w", "Walk around", "activity", null, 1)],
      [
        booking("old", "hotel", "Hotel Metropol", "2027-03-15T14:00:00", { end_at: `${DATE}T12:00:00`, city_id: "msk" }),
        booking("f", "flight", "Flight Moscow → Astana", `${DATE}T16:00:00`),
      ],
    );
    expect(out.map((e) => e.title)).toEqual(["Walk around", "Check-out · Hotel Metropol", "Astana hotel", "Flight Moscow → Astana"]);
  });

  it("ignores cancelled bookings", () => {
    const out = run([stop("a", "Baku → Astana", "transport", "09:00")], [booking("f", "flight", "Flight Baku → Astana", `${DATE}T09:00:00`, { status: "cancelled" })]);
    expect(out.map((e) => [e.title, e.badge])).toEqual([["Baku → Astana", null]]);
  });
});
