import { describe, expect, it } from "vitest";
import { BOOKING_FIELDS, bookingFields, durationBetween, nightsBetween } from "@/lib/booking-fields";
import { BOOKING_TYPES } from "@/lib/types";

describe("booking fields", () => {
  it("has a layout for every booking type, and falls back to other", () => {
    for (const t of BOOKING_TYPES) expect(BOOKING_FIELDS[t]).toBeDefined();
    expect(bookingFields("nonsense")).toBe(BOOKING_FIELDS.other);
    expect(bookingFields(null)).toBe(BOOKING_FIELDS.other);
  });

  it("asks stays for an address and no departure point", () => {
    expect(bookingFields("hotel").from).toBeUndefined();
    expect(bookingFields("hotel").to?.label).toBe("Address or area");
    expect(bookingFields("tour").to).toBeUndefined();
  });

  it("counts nights by calendar date", () => {
    expect(nightsBetween("2027-02-10T15:00", "2027-02-14T11:00")).toBe(4);
    expect(nightsBetween("2027-02-28T23:00", "2027-03-01T08:00")).toBe(1);
    expect(nightsBetween("2027-02-10T15:00", "2027-02-10T18:00")).toBeNull();
    expect(nightsBetween(null, "2027-02-10")).toBeNull();
  });

  it("formats a duration", () => {
    expect(durationBetween("2027-02-10T09:00", "2027-02-10T11:30")).toBe("2h 30m");
    expect(durationBetween("2027-02-10T09:00", "2027-02-10T12:00")).toBe("3h");
    expect(durationBetween("2027-02-10T09:00", "2027-02-10T09:45")).toBe("45m");
    expect(durationBetween("2027-02-10T09:00", "2027-02-11T12:00")).toBe("1d 3h");
    expect(durationBetween("2027-02-10", "2027-02-11")).toBeNull();
  });
});
