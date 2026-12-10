import { describe, expect, it } from "vitest";
import { parseMrzText, mrzCandidateLines } from "@/lib/mrz";
import { documentValidity, ruleOf } from "@/lib/document-types";
import { expiryBucket, filterDocuments, groupDocuments, NO_FILTERS, versionsOf, type ListDoc } from "@/lib/document-list";
import { normalizeDocumentType } from "@/lib/types";

// The ICAO 9303 specimen, with Azerbaijan as issuing state and nationality (neither is under a check digit).
const TD3 = ["P<AZEERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", "L898902C36AZE7408122F1204159ZE184226B<<<<<10"];

describe("MRZ", () => {
  it("reads a TD3 passport with every check digit passing", () => {
    const r = parseMrzText(`Some page text\n${TD3.join("\n")}\n`)!;
    expect(r.format).toBe("TD3");
    expect(r.valid).toBe(true);
    expect(r.number).toBe("L898902C3");
    expect(r.expiry).toBe("2012-04-15");
    expect(r.nationality).toBe("AZ");
    expect(r.surname).toBe("ERIKSSON");
    expect(r.failed).toEqual([]);
  });

  it("cleans OCR noise: spaces and look-alike chevrons", () => {
    const noisy = [TD3[0].replace(/<<</, "« <"), TD3[1].replace("<<<<<", "< < <<<")].join("\n");
    expect(mrzCandidateLines(noisy).every((l) => /^[A-Z0-9<]+$/.test(l))).toBe(true);
  });

  it("flags the number when its check digit fails", () => {
    const bad = TD3[1].replace("L898902C36", "L898902C46");
    const r = parseMrzText([TD3[0], bad].join("\n"))!;
    expect(r.valid).toBe(false);
    expect(r.failed).toContain("number");
  });

  it("finds nothing in ordinary text", () => {
    expect(parseMrzText("Passport\nRepublic of Azerbaijan\nSurname / Soyadı")).toBeNull();
  });
});

describe("Document types", () => {
  it("normalizes the old flight type to ticket", () => {
    expect(normalizeDocumentType("flight")).toBe("ticket");
    expect(normalizeDocumentType("nonsense")).toBe("other");
  });

  it("colors validity by time left", () => {
    const d = (expiry_date: string) => ({ type: "passport", expiry_date, issue_date: null });
    expect(documentValidity(d("2028-01-01"), "2026-12-10").level).toBe("good");
    expect(documentValidity(d("2027-05-01"), "2026-12-10").level).toBe("warning");
    expect(documentValidity(d("2027-01-15"), "2026-12-10").level).toBe("danger");
    expect(documentValidity(d("2026-12-01"), "2026-12-10").text).toMatch(/^Expired/);
    expect(documentValidity(d("2028-01-01"), "2026-12-10").text).toMatch(/^Valid until 01 Jan 2028 · .+ left$/);
  });

  it("ages a bank statement from its issue date and warns after 30 days", () => {
    const s = (issue_date: string) => ({ type: "bank_statement", expiry_date: null, issue_date });
    expect(ruleOf("bank_statement").expiry).toBe("recency");
    expect(documentValidity(s("2026-12-01"), "2026-12-10")).toEqual({ level: "good", text: "Issued 9 days ago" });
    expect(documentValidity(s("2026-10-01"), "2026-12-10").level).toBe("warning");
  });
});

const doc = (p: Partial<ListDoc> & { id: string }): ListDoc => ({ type: "other", title: p.id, reference_no: null, expiry_date: null, sensitive: false, trip_id: null, trip_country_id: null, ...p });

describe("Documents list", () => {
  const today = "2026-12-10";
  const docs = [
    doc({ id: "pass-new", type: "passport", title: "Passport", reference_no: "C01234567", expiry_date: "2030-01-01", sensitive: true }),
    doc({ id: "pass-old", type: "passport", title: "Passport (old)", expiry_date: "2027-01-01", archived_at: "2026-12-09", replaced_by: "pass-new" }),
    doc({ id: "pass-older", type: "passport", title: "Passport (older)", archived_at: "2020-01-01", replaced_by: "pass-old" }),
    doc({ id: "visa-ru", type: "visa", title: "Russia visa", expiry_date: "2027-01-20", trip_id: "ru", trip_country_id: "tc-ru" }),
    doc({ id: "ticket", type: "flight", title: "Boarding pass" }),
  ];
  const links = { ticket: { tripIds: ["kz"], bookingIds: ["b1"] } };

  it("buckets expiry at 90 days", () => {
    expect(expiryBucket("2026-12-01", today)).toBe("expired");
    expect(expiryBucket("2027-03-09", today)).toBe("soon");
    expect(expiryBucket("2027-03-10", today)).toBe("valid");
    expect(expiryBucket(null, today)).toBe("valid");
  });

  it("hides archived versions unless asked, and then shows only them", () => {
    expect(filterDocuments(docs, NO_FILTERS, { today, links }).map((d) => d.id)).toEqual(["pass-new", "visa-ru", "ticket"]);
    expect(filterDocuments(docs, { ...NO_FILTERS, archived: true }, { today, links }).map((d) => d.id)).toEqual(["pass-old", "pass-older"]);
  });

  it("searches title and reference number, and filters by type, trip and expiry", () => {
    const f = (p: Partial<typeof NO_FILTERS>) => filterDocuments(docs, { ...NO_FILTERS, ...p }, { today, links }).map((d) => d.id);
    expect(f({ query: "4567" })).toEqual(["pass-new"]);
    expect(f({ query: "russia" })).toEqual(["visa-ru"]);
    expect(f({ type: "ticket" })).toEqual(["ticket"]);
    expect(f({ tripId: "kz" })).toEqual(["ticket"]);
    expect(f({ expiry: "soon" })).toEqual(["visa-ru"]);
    expect(f({ sensitiveOnly: true })).toEqual(["pass-new"]);
  });

  it("groups by trip through links, with unlinked documents last", () => {
    const live = filterDocuments(docs, NO_FILTERS, { today, links });
    const groups = groupDocuments(live, "trip", { links, trips: [{ id: "ru", title: "Russia Winter 2027" }, { id: "kz", title: "Kazakhstan Nauryz 2027" }], countries: [], typeLabel: (t) => t });
    expect(groups.map((g) => [g.key, g.docs.map((d) => d.id)])).toEqual([
      ["ru", ["visa-ru"]],
      ["kz", ["ticket"]],
      ["none", ["pass-new"]],
    ]);
  });

  it("lists earlier versions newest first", () => {
    expect(versionsOf(docs[0], docs).map((d) => d.id)).toEqual(["pass-old", "pass-older"]);
    expect(versionsOf(docs[3], docs)).toEqual([]);
  });
});
