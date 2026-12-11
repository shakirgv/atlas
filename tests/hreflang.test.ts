import { describe, expect, it } from "vitest";
import { hreflangAlternates } from "@/i18n/hreflang";

describe("hreflangAlternates", () => {
  it("links every language of the home page", () => {
    expect(hreflangAlternates("az")).toEqual({
      canonical: "/az",
      languages: { en: "/en", az: "/az", ru: "/ru", tr: "/tr", "x-default": "/en" },
    });
  });

  it("keeps the page path and trims slashes", () => {
    const a = hreflangAlternates("ru", "/pricing/");
    expect(a.canonical).toBe("/ru/pricing");
    expect((a.languages as Record<string, string>)["x-default"]).toBe("/en/pricing");
  });
});
