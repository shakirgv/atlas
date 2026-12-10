import { describe, expect, it } from "vitest";
import { documentWarnings, warningKey } from "@/lib/document-warnings";
import { passportWarnings, entryAlerts } from "@/lib/alerts";
import { entryDisplayStatus, entryOverview, needsAttention, requirementText, type EntryRow } from "@/lib/entry";
import { normalizeDocumentType } from "@/lib/types";
import { passportBanners } from "@/components/entry/entry-table";

const today = "2026-12-10";
const passport = { id: "p1", type: "passport", title: "Passport", expiry_date: "2027-06-01" };
const russia = { id: "t-ru", title: "Russia Winter 2027", status: "planning", start_date: "2027-01-10", end_date: "2027-01-25" };
const world = { id: "t-wt", title: "World Tour 2037", status: "dreaming", start_date: "2037-01-01", end_date: "2037-12-01" };
const worldCopy = { ...world, id: "t-wt2", status: "planning" };

describe("document warnings", () => {
  it("keys each warning by document, trip and rule, and never repeats one", () => {
    const list = documentWarnings([passport, passport], [russia, russia], today);
    expect(list).toHaveLength(1);
    expect(list[0]!.key).toBe(warningKey("p1", "t-ru", "passport_6m"));
  });

  it("checks only the passport that expires last, so an old passport can't warn twice", () => {
    const old = { ...passport, id: "p0", expiry_date: "2026-12-31" };
    const list = documentWarnings([old, passport], [russia], today);
    expect(list.map((w) => w.docId)).toEqual(["p1"]);
  });

  it("leaves out archived passports", () => {
    expect(documentWarnings([{ ...passport, archived_at: "2026-01-01" }], [russia], today)).toEqual([]);
  });

  it("turns a dream trip's warning into an info note", () => {
    const [w] = documentWarnings([passport], [world], today);
    expect(w).toMatchObject({ dream: true, level: "info" });
  });

  it("adds the dates when two trips share a name", () => {
    const list = documentWarnings([passport], [world, worldCopy], today);
    expect(list).toHaveLength(2);
    expect(list.every((w) => w.subtitle)).toBe(true);
    expect(new Set(list.map((w) => w.key)).size).toBe(2);
  });

  it("keeps dream trips off the Heads-up", () => {
    const alerts = passportWarnings([passport] as never, [world, russia] as never, today);
    expect(alerts.map((a) => a.title)).toEqual(["Passport expires too soon for Russia Winter 2027"]);
  });
});

describe("entry rows", () => {
  const countries = [
    { id: "c-kz", trip_id: "t-kz", code: "KZ", name: "Kazakhstan", flag: "", trip_title: "Kazakhstan Nauryz 2027", arrive_date: "2027-03-18", depart_date: "2027-03-25" },
    { id: "c-fr", trip_id: "t-wt", code: "FR", name: "France", flag: "", trip_title: "World Tour 2037", arrive_date: "2037-01-01", depart_date: "2037-01-10" },
  ];
  const rows = entryOverview(countries, [{ trip_country_id: "c-kz", requirement_type: "visa_free", status: "not_needed", allowed_stay_days: 30, last_verified_on: "2026-12-01" }], {
    today,
    passportExpiry: "2027-03-20",
    dreamTripIds: new Set(["t-wt"]),
  });

  it("marks dream rows and keeps them out of the Heads-up", () => {
    expect(rows.find((r) => r.code === "FR")!.dream).toBe(true);
    expect(entryAlerts(rows).some((a) => a.title.includes("France"))).toBe(false);
  });

  it("shows the passport problem as a banner, not as attention on every row", () => {
    const kz = rows.find((r) => r.code === "KZ")!;
    expect(kz.warnings.some((w) => w.id === "passport")).toBe(true);
    expect(needsAttention(kz)).toBe(false);
    expect(passportBanners([kz])[0]!.text).toBe("Your passport expires before Kazakhstan Nauryz 2027 ends: affects 1 country");
  });

  it("says Not checked once: the requirement shows a dash", () => {
    const fr = rows.find((r) => r.code === "FR")!;
    expect(entryDisplayStatus(fr)).toBe("not_checked");
    expect(requirementText(fr)).toBe("—");
    expect(requirementText({ type: "visa_free", allowedStay: 90 } as EntryRow)).toBe("Visa free · 90 days");
  });
});

describe("document types", () => {
  it("reads an old Flight document as Ticket / boarding pass", () => {
    expect(normalizeDocumentType("flight")).toBe("ticket");
    expect(normalizeDocumentType("passport")).toBe("passport");
    expect(normalizeDocumentType("unknown")).toBe("other");
  });
});
