import { describe, expect, it } from "vitest";
import { answersMatch, goalPlan, inQuietHours, reminderDue, reviewDays, streak } from "@/lib/language/learn";
import { countryLanguageCodes } from "@/lib/language/catalog";

describe("answersMatch", () => {
  it("ignores case, punctuation and ё/е", () => {
    expect(answersMatch("спасибо", "Спасибо!")).toBe(true);
    expect(answersMatch("еще раз", "Ещё раз.")).toBe(true);
    expect(answersMatch("  Spasibo ", "Spasibo")).toBe(true);
    expect(answersMatch("da", "Net")).toBe(false);
    expect(answersMatch("", "")).toBe(false);
  });
  it("keeps й distinct from и", () => {
    expect(answersMatch("чаи", "чай")).toBe(false);
    expect(answersMatch("чай", "Чай")).toBe(true);
  });
  it("accepts either expected answer", () => {
    expect(answersMatch("privet", "Привет", "privet")).toBe(true);
  });
});

describe("streak", () => {
  it("counts consecutive days ending today or yesterday", () => {
    expect(streak(["2026-12-06", "2026-12-07", "2026-12-08"], "2026-12-08")).toBe(3);
    expect(streak(["2026-12-06", "2026-12-07"], "2026-12-08")).toBe(2);
    expect(streak(["2026-12-05"], "2026-12-08")).toBe(0);
  });
  it("groups reviews by local day", () => {
    expect(reviewDays(["2026-12-08T01:00:00Z", "2026-12-08T05:00:00Z", "2026-12-07T23:30:00Z"], "UTC")).toEqual(["2026-12-07", "2026-12-08"]);
  });
});

describe("goalPlan", () => {
  it("spreads the remaining phrases over the days left, at least 3 a day", () => {
    const p = goalPlan({ target: 50, learned: 10, today: "2026-12-08", startedOn: "2026-12-01", departure: "2027-02-10" });
    expect(p.remaining).toBe(40);
    expect(p.daysLeft).toBe(64);
    expect(p.perDay).toBe(3);
    expect(p.status).toBe("on_track");
  });
  it("is behind when below an even pace", () => {
    const p = goalPlan({ target: 50, learned: 2, today: "2027-02-01", startedOn: "2026-12-01", departure: "2027-02-10" });
    expect(p.status).toBe("behind");
    expect(p.perDay).toBe(6);
  });
  it("is done when the target is reached", () => {
    expect(goalPlan({ target: 50, learned: 55, today: "2027-02-01", startedOn: "2026-12-01", departure: "2027-02-10" }).status).toBe("done");
  });
});

describe("reminders", () => {
  it("handles quiet hours across midnight", () => {
    expect(inQuietHours("23:30", "22:00", "07:00")).toBe(true);
    expect(inQuietHours("06:59", "22:00", "07:00")).toBe(true);
    expect(inQuietHours("20:00", "22:00", "07:00")).toBe(false);
    expect(inQuietHours("20:00", null, null)).toBe(false);
  });
  it("fires once, after the time, only with cards due, outside quiet hours", () => {
    const base = { nowHHMM: "20:05", reminderTime: "20:00", due: 5, firedToday: false, quietStart: null, quietEnd: null };
    expect(reminderDue(base)).toBe(true);
    expect(reminderDue({ ...base, due: 0 })).toBe(false);
    expect(reminderDue({ ...base, firedToday: true })).toBe(false);
    expect(reminderDue({ ...base, nowHHMM: "19:59" })).toBe(false);
    expect(reminderDue({ ...base, quietStart: "20:00", quietEnd: "07:00" })).toBe(false);
  });
});

describe("country languages", () => {
  it("maps country facts to language codes", () => {
    expect(countryLanguageCodes("RU")).toEqual(["ru"]);
    expect(countryLanguageCodes("KZ")).toEqual(["kk", "ru"]);
    expect(countryLanguageCodes("IT")).toEqual(["it"]);
  });
});
