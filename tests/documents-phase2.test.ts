import { describe, expect, it } from "vitest";
import { entryAlerts } from "@/lib/alerts";
import { applyByFromProcessing, effectiveApplyBy, entryOverview, entryWarnings, isEntryReady, type EntryRow } from "@/lib/entry";
import { parseSuggestion, suggestionSourceText, suggestionText, visaSuggestion } from "@/lib/visa-suggestions";
import { entryBulkSchema } from "@/lib/validation";
import { describeBulk, sortEntryRows } from "@/lib/entry-table";

const today = "2026-12-10";

describe("apply-by from the processing time", () => {
  it("is arrival minus processing minus 14 days, for visas that need an application", () => {
    expect(applyByFromProcessing("e_visa", "2027-03-18", 30)).toBe("2027-02-02");
    expect(applyByFromProcessing("visa_free", "2027-03-18", 30)).toBeNull();
    expect(applyByFromProcessing("e_visa", "2027-03-18", null)).toBeNull();
  });

  it("prefers a typed date", () => {
    expect(effectiveApplyBy({ apply_by: "2027-01-05", requirement_type: "e_visa", processing_days: 30 }, "2027-03-18")).toBe("2027-01-05");
  });

  it("puts 'Apply for Kazakhstan e-Visa by 01 Feb' on the Heads-up within 30 days", () => {
    const rows = entryOverview(
      [{ id: "c-kz", trip_id: "t-kz", code: "KZ", name: "Kazakhstan", flag: "", trip_title: "Kazakhstan Nauryz 2027", arrive_date: "2027-03-17", depart_date: "2027-03-25" }],
      [{ trip_country_id: "c-kz", requirement_type: "e_visa", status: "to_apply", processing_days: 30, last_verified_on: today }],
      { today: "2027-01-10", passportExpiry: null },
    );
    expect(rows[0]!.applyBy).toBe("2027-02-01");
    expect(entryAlerts(rows).map((a) => a.title)).toContain("Apply for Kazakhstan e-Visa by 01 Feb");
  });

  it("stays quiet more than 30 days ahead", () => {
    const w = entryWarnings({ status: "to_apply", requirement_type: "e_visa", processing_days: 10, last_verified_on: today }, { arrive: "2027-06-01", depart: "2027-06-10", today });
    expect(w.some((x) => x.id === "apply_by")).toBe(false);
  });
});

describe("unverified suggestions", () => {
  it("reads the dataset's words", () => {
    expect(parseSuggestion("90")).toEqual({ type: "visa_free", days: 90 });
    expect(parseSuggestion("e-visa")).toEqual({ type: "e_visa", days: null });
    expect(parseSuggestion("eta")).toEqual({ type: "e_visa", days: null });
    expect(parseSuggestion("visa on arrival")).toEqual({ type: "visa_on_arrival", days: null });
    expect(parseSuggestion("no admission")).toBeNull();
    expect(parseSuggestion("-1")).toBeNull();
  });

  it("exists only for the bundled passport, and can be turned off", () => {
    expect(visaSuggestion("AZ", "TR")).not.toBeNull();
    expect(visaSuggestion("DE", "TR")).toBeNull();
    expect(visaSuggestion("AZ", "AZ")).toBeNull();
    expect(visaSuggestion("AZ", "TR", false)).toBeNull();
  });

  it("says where it comes from", () => {
    const s = { type: "visa_free" as const, days: 90, snapshot: "2026-02-18" };
    expect(suggestionText(s)).toBe("Visa free · 90 days");
    expect(suggestionSourceText(s)).toBe("Suggested (unverified, data from 18 Feb 2026)");
  });

  it("is never Ready while it is a draft", () => {
    const req = { status: "not_needed", requirement_type: "visa_free", last_verified_on: today, draft_source: "suggestion" };
    expect(isEntryReady(req, [])).toBe(false);
    expect(isEntryReady({ ...req, draft_source: null }, [])).toBe(true);
  });
});

describe("Visas & entry table", () => {
  const base = { flag: "", tripTitle: "", arrive: null, depart: null, type: "not_checked", status: "not_checked", allowedStay: null, lastVerified: null, applyBy: null, draft: false, ready: false, dream: false } as const;
  const make = (r: object) => ({ ...base, warnings: [], ...r }) as unknown as EntryRow;
  const rows = [
    make({ tripCountryId: "b", tripId: "t1", order: 1, code: "KZ", name: "Kazakhstan", lastVerified: "2026-11-01" }),
    make({ tripCountryId: "a", tripId: "t1", order: 0, code: "RU", name: "Russia" }),
    make({ tripCountryId: "c", tripId: "t0", order: 0, code: "FR", name: "France", lastVerified: "2026-10-01" }),
  ];
  const trips = [
    { id: "t0", title: "Earlier", dream: false, start: "2026-12-20", end: null },
    { id: "t1", title: "Later", dream: false, start: "2027-01-10", end: null },
  ];

  it("sorts by route: trips by date, then each trip's order", () => {
    expect(sortEntryRows(rows, "route", trips).map((r) => r.code)).toEqual(["FR", "RU", "KZ"]);
  });

  it("sorts by country name, and by verified date with never first", () => {
    expect(sortEntryRows(rows, "country", trips).map((r) => r.code)).toEqual(["FR", "KZ", "RU"]);
    expect(sortEntryRows(rows, "verified", trips).map((r) => r.code)).toEqual(["RU", "FR", "KZ"]);
  });
});

describe("bulk edit", () => {
  it("needs at least one change and only knows its own fields", () => {
    expect(() => entryBulkSchema.parse({})).toThrow();
    expect(() => entryBulkSchema.parse({ notes: "x" })).toThrow();
    expect(entryBulkSchema.parse({ allowed_stay_days: "30", verify: true })).toEqual({ allowed_stay_days: 30, verify: true });
  });

  it("describes the change for the confirmation", () => {
    expect(describeBulk({ requirement_type: "visa_free", allowed_stay_days: "90", verify: true })).toEqual(["Requirement: Visa free", "Allowed stay: 90 days", "Marked as verified today"]);
  });
});
