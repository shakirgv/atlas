import { describe, expect, it } from "vitest";
import { pluralForm, pluralize, pluralWord } from "@/lib/plural";
import { daysNightsText, distinctDays, nightsText, spanDays, stayDates, stayDays, stayNights, travelDayFor, travelDays } from "@/lib/stay";

const route = [
  { id: "msk", name: "Moscow", arrive: "2027-02-10", depart: "2027-02-14" },
  { id: "spb", name: "Saint Petersburg", arrive: "2027-02-14", depart: "2027-02-17" },
  { id: "kzn", name: "Kazan", arrive: "2027-02-17", depart: "2027-02-20" },
];

describe("stays", () => {
  it("counts nights as depart minus arrive and days as nights plus one", () => {
    expect(stayNights("2027-02-10", "2027-02-14")).toBe(4);
    expect(stayDays("2027-02-10", "2027-02-14")).toBe(5);
    expect(daysNightsText("2027-02-10", "2027-02-14")).toBe("5 days · 4 nights");
    expect(nightsText("2027-02-10", "2027-02-14")).toBe("4 nights");
  });
  it("reads a same-day stay as 1 day and 0 nights", () => {
    expect(daysNightsText("2027-02-10", "2027-02-10")).toBe("1 day · 0 nights");
    expect(daysNightsText("2027-02-10", "2027-02-11")).toBe("2 days · 1 night");
  });
  it("says nothing without both dates or with backwards dates", () => {
    expect(stayNights(null, "2027-02-10")).toBeNull();
    expect(stayDays("2027-02-10", "2027-02-09")).toBeNull();
    expect(daysNightsText(null, null)).toBe("");
    expect(nightsText("2027-02-10", undefined)).toBe("");
  });
  it("finds the travel days between consecutive stops", () => {
    const t = travelDays(route);
    expect([...t.keys()]).toEqual(["2027-02-14", "2027-02-17"]);
    expect(travelDayFor("msk", "2027-02-14", t)).toEqual({ other: "Saint Petersburg", direction: "leaving" });
    expect(travelDayFor("spb", "2027-02-14", t)).toEqual({ other: "Moscow", direction: "arriving" });
    expect(travelDayFor("kzn", "2027-02-14", t)).toBeNull();
    expect(travelDayFor("msk", "2027-02-12", t)).toBeNull();
  });
  it("does not make a travel day when the dates leave a gap", () => {
    expect(travelDays([route[0]!, { ...route[1]!, arrive: "2027-02-15" }]).size).toBe(0);
  });
  it("does not double count travel days in a total", () => {
    const summed = route.reduce((s, r) => s + stayDays(r.arrive, r.depart)!, 0);
    expect(summed).toBe(5 + 4 + 4);
    expect(distinctDays(route.map((r) => ({ start: r.arrive, end: r.depart })))).toBe(11);
    expect(spanDays("2027-02-10", "2027-02-20")).toBe(11);
  });
  it("lists the dates of a stay", () => {
    expect(stayDates("2027-02-10", "2027-02-12")).toEqual(["2027-02-10", "2027-02-11", "2027-02-12"]);
  });
});

describe("plurals", () => {
  it("builds regular and y/es plurals", () => {
    expect(pluralForm("city")).toBe("cities");
    expect(pluralForm("country")).toBe("countries");
    expect(pluralForm("memory")).toBe("memories");
    expect(pluralForm("day")).toBe("days");
    expect(pluralForm("box")).toBe("boxes");
  });
  it("picks the form from the count", () => {
    expect(pluralize(1, "country")).toBe("1 country");
    expect(pluralize(2, "country")).toBe("2 countries");
    expect(pluralize(0, "city")).toBe("0 cities");
    expect(pluralize(1, "night")).toBe("1 night");
    expect(pluralize(1, "document")).toBe("1 document");
    expect(pluralize(3, "person", "people")).toBe("3 people");
    expect(pluralWord(1, "place")).toBe("place");
  });
});

import { cityStayIssues } from "@/lib/city-stay";

describe("city stay checks", () => {
  const parent = { arrive: "2027-02-10", depart: "2027-02-20" };
  const others = [{ id: "spb", name: "Saint Petersburg", arrive_date: "2027-02-14", depart_date: "2027-02-17" }];
  it("accepts dates inside the country stop", () => {
    const r = cityStayIssues({ start: "2027-02-10", end: "2027-02-14" }, parent, others);
    expect(r.outside).toBeNull();
    expect(r.overlaps).toEqual([]);
    expect(r.travelDays).toEqual([{ name: "Saint Petersburg", date: "2027-02-14" }]);
  });
  it("names the allowed range when outside", () => {
    expect(cityStayIssues({ start: "2027-02-09", end: "2027-02-12" }, parent, []).outside).toEqual({ start: "2027-02-10", end: "2027-02-20" });
    expect(cityStayIssues({ start: "2027-02-18", end: "2027-02-21" }, parent, []).outside).not.toBeNull();
  });
  it("warns about a real overlap but not a travel day", () => {
    expect(cityStayIssues({ start: "2027-02-12", end: "2027-02-15" }, parent, others).overlaps).toEqual([{ name: "Saint Petersburg", start: "2027-02-14", end: "2027-02-15" }]);
    expect(cityStayIssues({ start: "2027-02-17", end: "2027-02-20" }, parent, others).overlaps).toEqual([]);
  });
  it("has nothing to check without dates", () => {
    expect(cityStayIssues({ start: "", end: "" }, parent, others)).toEqual({ outside: null, overlaps: [], travelDays: [] });
  });
});
