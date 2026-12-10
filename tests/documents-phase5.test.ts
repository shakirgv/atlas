import { describe, expect, it } from "vitest";
import { buildAlerts, documentExpiryAlerts, expiringDocuments } from "@/lib/alerts";
import { expiryNotice } from "@/lib/expiry-notices";

const today = "2026-12-10";
const doc = (id: string, type: string, expiry_date: string | null, extra: Record<string, unknown> = {}) => ({ id, type, title: id, expiry_date, ...extra });

describe("Heads-up: expiring documents", () => {
  it("warns within 90 days, red under 30, and says nothing before", () => {
    const alerts = documentExpiryAlerts([doc("visa", "visa", "2027-02-01"), doc("insurance", "insurance", "2026-12-20"), doc("id", "id", "2030-01-01")], today);
    expect(alerts.map((a) => [a.id, a.level])).toEqual([
      ["doc-insurance", "danger"],
      ["doc-visa", "warning"],
    ]);
    expect(alerts[0]!.title).toBe("insurance expires in 10 days");
  });

  it("drops a document already replaced by a newer valid one of the same type", () => {
    const old = doc("old passport", "passport", "2026-11-01");
    const fresh = doc("new passport", "passport", "2036-11-01");
    expect(expiringDocuments([old, fresh], today)).toEqual([]);
    expect(expiringDocuments([old], today).map((d) => d.id)).toEqual(["old passport"]);
  });

  it("leaves out archived versions", () => {
    expect(expiringDocuments([doc("v1", "visa", "2026-12-31", { archived_at: "2026-12-01" })], today)).toEqual([]);
  });

  it("raises one passport problem for Russia Winter 2027 and nothing for World Tour 2037", () => {
    const passport = { ...doc("Passport", "passport", "2027-06-01"), file_path: null, sensitive: true, trip_id: null, trip_country_id: null };
    const trips = [
      { id: "t-ru", title: "Russia Winter 2027", status: "planning", start_date: "2027-01-10", end_date: "2027-01-25" },
      { id: "t-kz", title: "Kazakhstan Nauryz 2027", status: "planning", start_date: "2027-03-18", end_date: "2027-03-25" },
      { id: "t-wt", title: "World Tour 2037", status: "dreaming", start_date: "2037-01-01", end_date: "2037-12-01" },
    ];
    const alerts = buildAlerts({ documents: [passport] as never, trips: trips as never, countries: [], expenses: [] });
    const passportAlerts = alerts.filter((a) => a.kind === "passport");
    expect(passportAlerts.map((a) => a.title)).toEqual(["Passport expires too soon for Russia Winter 2027", "Passport expires too soon for Kazakhstan Nauryz 2027"]);
    expect(alerts.some((a) => a.title.includes("World Tour"))).toBe(false);
  });
});

describe("Expiry notifications", () => {
  const passport = { id: "p", name: "Passport", expiry: "2027-03-01" };

  it("fires at 90, 30 and 7 days, each step once", () => {
    expect(expiryNotice(passport, "2026-11-30")).toBeNull();
    expect(expiryNotice(passport, "2026-12-01")?.key).toBe("p:2027-03-01:90");
    expect(expiryNotice(passport, "2027-01-15")?.key).toBe("p:2027-03-01:90");
    expect(expiryNotice(passport, "2027-01-30")?.key).toBe("p:2027-03-01:30");
    expect(expiryNotice(passport, "2027-02-22")).toMatchObject({ key: "p:2027-03-01:7", title: "Passport expires in 7 days" });
    expect(expiryNotice(passport, "2027-03-01")?.title).toBe("Passport expires today");
    expect(expiryNotice(passport, "2027-03-02")).toBeNull();
  });

  it("announces a renewed document again, by its new date", () => {
    expect(expiryNotice({ ...passport, expiry: "2027-03-05" }, "2027-02-26")?.key).toBe("p:2027-03-05:7");
  });
});
