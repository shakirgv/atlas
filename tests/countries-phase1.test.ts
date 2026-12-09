import { describe, expect, it } from "vitest";
import { itemKind } from "@/lib/item-icons";
import { autoGeoStatus } from "@/lib/status";
import { combinedNotes, notesPreview } from "@/lib/country-notes";
import { contactProblem, mergeCountryInfo } from "@/lib/country-info";
import { passportToLink } from "@/lib/entry";
import { legCosts, unpricedWarning } from "@/lib/leg-costs";
import type { TripLeg } from "@/lib/trip-legs";

describe("itinerary icons", () => {
  it("shows a flight for a transport item titled as one", () => {
    expect(itemKind({ type: "transport", title: "08:05 Flight Baku → Moscow" })).toBe("flight");
    expect(itemKind({ type: "transport", title: "Sapsan to St Petersburg" })).toBe("train");
    expect(itemKind({ type: "stay", title: "Hotel check-out" })).toBe("checkout");
    expect(itemKind({ type: "activity", title: "Tretyakov Gallery" })).toBe("museum");
    expect(itemKind({ type: "activity", title: "Red Square" }, "sight")).toBe("sight");
  });
});

describe("automatic status", () => {
  it("follows the dates", () => {
    expect(autoGeoStatus("planned", "2020-01-01", "2020-01-05", "2026-12-09")).toBe("visited");
    expect(autoGeoStatus("wishlist", "2027-01-01", "2027-01-05", "2026-12-09")).toBe("planned");
    expect(autoGeoStatus("visited", null, null, "2026-12-09")).toBe("visited");
    expect(autoGeoStatus("wishlist", null, null, "2026-12-09")).toBe("wishlist");
  });
});

describe("one notes place", () => {
  it("appends Essentials notes once, after a divider", () => {
    expect(combinedNotes("A", "B")).toBe("A\n\n---\n\nB");
    expect(combinedNotes("A\n\n---\n\nB", "B")).toBe("A\n\n---\n\nB");
    expect(combinedNotes(null, "B")).toBe("B");
    expect(notesPreview("1\n2\n3\n4\n5\n6\n7").more).toBe(true);
  });
});

describe("embassy contacts", () => {
  it("moves an email out of the phone field and validates input", () => {
    const m = mergeCountryInfo("RU", { embassy_phone: "consul@mfa.gov.az" });
    expect(m.embassy_email.value).toBe("consul@mfa.gov.az");
    expect(m.embassy_phone.value).toBeNull();
    expect(contactProblem("phone", "+7 495 123-45-67")).toBeNull();
    expect(contactProblem("phone", "call me")).not.toBeNull();
    expect(contactProblem("email", "nope")).not.toBeNull();
    expect(contactProblem("url", "example.com")).toBeNull();
  });
});

describe("passport link", () => {
  const docs = [
    { id: "old", type: "passport", expiry_date: "2025-01-01" },
    { id: "a", type: "passport", expiry_date: "2030-01-01" },
    { id: "b", type: "passport", expiry_date: "2032-01-01" },
  ];
  it("links the only valid passport, or the one that expires last", () => {
    expect(passportToLink(docs.slice(0, 2), "2027-01-01")).toEqual({ doc: docs[1], several: false });
    expect(passportToLink(docs, "2027-01-01")).toEqual({ doc: docs[2], several: true });
  });
});

describe("leg costs", () => {
  const end = (name: string, home = false) => ({ key: name, name, lat: 0, lng: 0, home, tripCountryId: home ? null : "ru", countryCode: null, arrive: null, depart: null, nights: null });
  const leg = (from: string, to: string, isReturn: boolean): TripLeg => ({ key: `${from}>${to}`, from: end(from, from === "Baku"), to: end(to, to === "Baku"), tripCountryId: "ru", mode: "flight", date: null, time: null, booking: null, bookingTitle: null, km: null, isReturn });
  it("prices a leg from its estimate and flags the rest", () => {
    const costs = legCosts([leg("Baku", "Moscow", false), leg("Kazan", "Baku", true)], [{ id: "e", kind: "planned", title: "Baku → Moscow", amount_base: 300, trip_country_id: "ru" }], [], "AZN");
    expect(costs.map((c) => c.amount)).toEqual([300, null]);
    expect(unpricedWarning(1)).toBe("1 leg has no cost. The total may be too low.");
  });
});
