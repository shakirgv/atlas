import { describe, expect, it } from "vitest";
import { countryTabHref, groupOf, isLegacyCountryTab, resolveCountryTab } from "@/lib/country-tabs";
import { entryAlerts } from "@/lib/alerts";

describe("country tabs", () => {
  it("maps every old flat tab to its group", () => {
    expect(resolveCountryTab("itinerary")).toEqual({ tab: "plan", sub: "itinerary" });
    expect(resolveCountryTab("entry")).toEqual({ tab: "prepare", sub: "entry" });
    expect(resolveCountryTab("essentials")).toEqual({ tab: "prepare", sub: "essentials" });
    expect(resolveCountryTab("documents")).toEqual({ tab: "prepare", sub: "documents" });
    expect(resolveCountryTab("memories")).toEqual({ tab: "journal", sub: "memories" });
    expect(resolveCountryTab("notes")).toEqual({ tab: "journal", sub: "notes" });
    expect(resolveCountryTab("cities")).toEqual({ tab: "plan", sub: "cities" });
    expect(resolveCountryTab("places")).toEqual({ tab: "plan", sub: "places" });
    expect(resolveCountryTab("budget")).toEqual({ tab: "budget", sub: null });
    expect(resolveCountryTab("overview")).toEqual({ tab: "overview", sub: null });
  });
  it("keeps a valid pair, fixes a broken one and falls back to Overview", () => {
    expect(resolveCountryTab("plan", "places")).toEqual({ tab: "plan", sub: "places" });
    expect(resolveCountryTab("plan", "notes")).toEqual({ tab: "plan", sub: "cities" });
    expect(resolveCountryTab("budget", "cities")).toEqual({ tab: "budget", sub: null });
    expect(resolveCountryTab("nonsense")).toEqual({ tab: "overview", sub: null });
    expect(resolveCountryTab(null)).toEqual({ tab: "overview", sub: null });
    expect(groupOf("documents")).toBe("prepare");
  });
  it("redirects only what is not already in the new form", () => {
    expect(isLegacyCountryTab("itinerary")).toBe(true);
    expect(isLegacyCountryTab("plan")).toBe(true);
    expect(isLegacyCountryTab("plan", "itinerary")).toBe(false);
    expect(isLegacyCountryTab("budget")).toBe(false);
    expect(isLegacyCountryTab(null)).toBe(false);
  });
  it("builds links in the new form", () => {
    expect(countryTabHref("c1", "entry")).toBe("/countries/c1?tab=prepare&sub=entry");
    expect(countryTabHref("c1", "budget")).toBe("/countries/c1?tab=budget");
    const [alert] = entryAlerts([{ tripCountryId: "c1", name: "Russia", flag: "", warnings: [{ id: "recheck", level: "warning", label: "" }] } as never]);
    expect(alert!.href).toBe("/countries/c1?tab=prepare&sub=entry");
  });
});
