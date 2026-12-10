import { afterEach, describe, expect, it } from "vitest";
import { base32Decode, totp } from "@/lib/totp";
import { formatRecoveryCode, looksLikeRecoveryCode, normalizeRecoveryCode } from "@/lib/recovery-codes";
import { activityCsv, filterActivity, groupActivity, type ActivityItem } from "@/lib/activity-log";
import { groupOfSection, searchSettings, settingsHref } from "@/lib/settings-registry";
import { DEFAULT_PREFS, inQuietHours, mergePrefs, readPrefs } from "@/lib/prefs";
import { countryRanks } from "@/lib/enrichment/queue";
import { deviceLabel } from "@/lib/user-agent";
import { fmtBytes, fmtDistance, fmtTemp, setUnitPrefs } from "@/lib/format";
import { fmtDate, fmtRange } from "@/lib/dates";
import { foldName, metresBetween, nameSimilarity, pairKey, pairsWithin, placesLookAlike } from "@/lib/duplicates";
import { MATCH_KEYS, summarize } from "@/lib/import-match";
import { alertType, applyHeadsUpPrefs, backupAlert } from "@/lib/heads-up-prefs";
import { decryptBackup, encryptBackup, isEncryptedBackup } from "@/lib/backup-crypto";
import type { Alert } from "@/lib/alerts";

afterEach(() => setUnitPrefs(DEFAULT_PREFS.units));

describe("TOTP", () => {
  // RFC 6238 test vector: the ASCII secret "12345678901234567890" in base32.
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  it("decodes base32", () => {
    expect(base32Decode(secret).toString("ascii")).toBe("12345678901234567890");
  });
  it("matches the RFC 6238 SHA-1 vectors (last 6 digits)", () => {
    expect(totp(secret, 59_000)).toBe("287082");
    expect(totp(secret, 1_111_111_109_000)).toBe("081804");
    expect(totp(secret, 1_234_567_890_000)).toBe("005924");
  });
});

describe("recovery codes", () => {
  it("formats 12 characters in three groups", () => {
    const code = formatRecoveryCode(new Uint8Array(16).fill(7));
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  });
  it("accepts dashes, spaces and lower case", () => {
    expect(normalizeRecoveryCode("k7qx m2pa-9rtd")).toBe("K7QXM2PA9RTD");
    expect(looksLikeRecoveryCode("k7qx-m2pa-9rtd")).toBe(true);
    expect(looksLikeRecoveryCode("123456")).toBe(false);
  });
});

const item = (over: Partial<ActivityItem>): ActivityItem => ({ id: Math.random().toString(36), at: "2026-12-10T10:00:00Z", category: "security", action: "Wrong PIN", title: null, detail: null, newDevice: false, ...over });

describe("activity log", () => {
  it("groups consecutive identical events", () => {
    const groups = groupActivity([item({ at: "2026-12-10T10:05:00Z" }), item({ at: "2026-12-10T10:03:00Z" }), item({ at: "2026-12-10T10:00:00Z" }), item({ action: "PIN set" })]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ count: 3, from: "2026-12-10T10:00:00Z", to: "2026-12-10T10:05:00Z" });
  });
  it("filters by category and date", () => {
    const list = [item({ category: "share", at: "2026-11-01T00:00:00Z" }), item({ category: "security" })];
    expect(filterActivity(list, { category: "share" })).toHaveLength(1);
    expect(filterActivity(list, { from: "2026-12-01" })).toHaveLength(1);
  });
  it("exports CSV without IP addresses", () => {
    const csv = activityCsv([item({ detail: 'Said "hi", twice' })]);
    expect(csv.split("\n")[0]).not.toMatch(/ip/i);
    expect(csv).toContain('"Said ""hi"", twice"');
  });
});

describe("settings search", () => {
  it("finds settings by label and keyword", () => {
    expect(searchSettings("currency")[0]?.anchor).toBe("s-base-currency");
    expect(searchSettings("2fa").map((s) => s.anchor)).toContain("s-authenticator");
    expect(searchSettings("")).toEqual([]);
  });
  it("links to the group page and finds the group of an old anchor", () => {
    expect(settingsHref({ group: "security", anchor: "s-pin" })).toBe("/settings/security#s-pin");
    expect(groupOfSection("enrichment")).toBe("services");
    expect(groupOfSection("nope")).toBeNull();
  });
});

describe("prefs", () => {
  it("falls back to defaults key by key", () => {
    const p = readPrefs({ units: { distance: "mi" }, planning: "broken" });
    expect(p.units.distance).toBe("mi");
    expect(p.planning).toEqual(DEFAULT_PREFS.planning);
  });
  it("merges one notification type without touching the others", () => {
    const p = mergePrefs(DEFAULT_PREFS, { notify: { payment_due: { lead: 2 } } });
    expect(p.notify.payment_due).toMatchObject({ on: true, headsUp: true, lead: 2 });
    expect(p.notify.free_cancel).toEqual(DEFAULT_PREFS.notify.free_cancel);
  });
  it("knows quiet hours across midnight", () => {
    const q = { on: true, start: "23:00", end: "08:00" };
    expect(inQuietHours(q, "23:30")).toBe(true);
    expect(inQuietHours(q, "07:59")).toBe(true);
    expect(inQuietHours(q, "12:00")).toBe(false);
    expect(inQuietHours({ ...q, on: false }, "23:30")).toBe(false);
  });
});

describe("enrichment order", () => {
  it("puts upcoming trips first (nearest start), then past trips (most recent first)", () => {
    const trips = [
      { id: "past-old", start_date: "2020-01-01", end_date: "2020-01-10", created_at: "a" },
      { id: "far", start_date: "2028-01-01", created_at: "b" },
      { id: "past-new", start_date: "2025-06-01", end_date: "2025-06-10", created_at: "c" },
      { id: "soon", start_date: "2027-01-01", created_at: "d" },
      { id: "now", start_date: "2026-12-01", end_date: "2026-12-20", created_at: "e" },
    ];
    const countries = trips.map((t, i) => ({ id: `c-${t.id}`, trip_id: t.id, order_index: i }));
    const rank = countryRanks(trips, countries, "2026-12-10");
    const order = [...rank.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id.slice(2));
    expect(order).toEqual(["now", "soon", "far", "past-new", "past-old"]);
  });
});

describe("device labels", () => {
  it("names browser and system", () => {
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")).toBe("Chrome on Windows");
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(deviceLabel(null)).toBe("Unknown device");
  });
});

describe("units & formats", () => {
  it("formats distance in km or miles", () => {
    expect(fmtDistance(12.4)).toBe("12 km");
    expect(fmtDistance(0.25)).toBe("250 m");
    setUnitPrefs({ ...DEFAULT_PREFS.units, distance: "mi" });
    expect(fmtDistance(16.09344)).toBe("10 mi");
  });
  it("formats temperature in °C or °F", () => {
    expect(fmtTemp(21.4)).toBe("21°C");
    setUnitPrefs({ ...DEFAULT_PREFS.units, temperature: "f" });
    expect(fmtTemp(0)).toBe("32°F");
    expect(fmtTemp(null)).toBe("—");
  });
  it("keeps the default date look and follows the date setting", () => {
    expect(fmtDate("2026-12-08")).toBe("08 Dec 2026");
    expect(fmtRange("2026-12-08", "2026-12-14")).toBe("08 – 14 Dec 2026");
    setUnitPrefs({ ...DEFAULT_PREFS.units, date: "ymd" });
    expect(fmtDate("2026-12-08")).toBe("2026-12-08");
  });
  it("formats bytes", () => {
    expect(fmtBytes(2048)).toBe("2 KB");
    expect(fmtBytes(5 * 1024 * 1024)).toBe("5 MB");
  });
});

describe("duplicates", () => {
  it("folds accents, case and (copy)", () => {
    expect(foldName("Café de Flore (copy)")).toBe("cafe de flore");
    expect(nameSimilarity("World Tour 2037", "World tour 2037 (copy)")).toBe(1);
    expect(nameSimilarity("Louvre", "Orsay")).toBeLessThan(0.5);
  });
  it("matches places by a similar name, or a fairly similar one within 100 m", () => {
    expect(metresBetween({ lat: 48.8606, lng: 2.3376 }, { lat: 48.8611, lng: 2.3376 })).toBeLessThan(100);
    expect(placesLookAlike({ name: "Louvre Museum", lat: 48.8606, lng: 2.3376 }, { name: "Musée du Louvre", lat: 48.8611, lng: 2.3376 })).toBe(true);
    expect(placesLookAlike({ name: "Louvre Museum", lat: 48.8606, lng: 2.3376 }, { name: "Musée du Louvre", lat: 48.9, lng: 2.4 })).toBe(false);
  });
  it("skips dismissed pairs, in either order", () => {
    const groups = new Map([["g", [{ id: "a" }, { id: "b" }, { id: "c" }]]]);
    const all = pairsWithin(groups, () => true, new Set());
    expect(all).toHaveLength(3);
    expect(pairsWithin(groups, () => true, new Set([pairKey("b", "a")]))).toHaveLength(2);
  });
});

describe("import matching", () => {
  it("recognises a trip by title and start date, and a country within its trip", () => {
    expect(MATCH_KEYS.trips!({ title: " World Tour 2037 ", start_date: "2037-01-01" })).toBe("world tour 2037|2037-01-01");
    expect(MATCH_KEYS.trip_countries!({ trip_id: "t1", country_code: "FR" })).toBe("t1|fr");
    expect(MATCH_KEYS.cities!({ name: "Paris" })).toBeNull();
  });
  it("summarizes counts in words", () => {
    expect(summarize({ trips: 1, expenses: 14 })).toBe("1 trip, 14 expenses");
  });
});

const alert = (id: string, kind: Alert["kind"] = "booking"): Alert => ({ id, kind, level: "info", title: id, detail: "", href: "/" });

describe("Heads-up preferences", () => {
  it("maps alerts to notification types", () => {
    expect(alertType(alert("pay-1"))).toBe("payment_due");
    expect(alertType(alert("entry-x-apply_by", "entry"))).toBe("visa_apply_by");
    expect(alertType(alert("cap-1", "budget"))).toBe("budget_over");
    expect(alertType(alert("jetlag-1", "jetlag"))).toBeNull();
  });
  it("drops types with Heads-up off and adds a due backup reminder", () => {
    const prefs = mergePrefs(DEFAULT_PREFS, { notify: { payment_due: { headsUp: false } }, backupReminder: "weekly" });
    const out = applyHeadsUpPrefs([alert("pay-1"), alert("cancel-1")], prefs, { lastBackupAt: "2026-12-01T10:00:00Z", today: "2026-12-10" });
    expect(out.map((a) => a.id)).toEqual(["cancel-1", "backup-due"]);
    expect(out[1].title).toBe("Last backup 9 days ago");
    expect(backupAlert("monthly", "2026-12-01T10:00:00Z", "2026-12-10")).toBeNull();
    expect(backupAlert("off", null, "2026-12-10")).toBeNull();
  });
});

describe("encrypted backups", () => {
  it("round-trips with the right passphrase and refuses a wrong one", async () => {
    const data = new TextEncoder().encode("atlas backup");
    const enc = await encryptBackup(data, "correct horse battery");
    expect(isEncryptedBackup(enc)).toBe(true);
    expect(new TextDecoder().decode(await decryptBackup(enc, "correct horse battery"))).toBe("atlas backup");
    await expect(decryptBackup(enc, "wrong passphrase")).rejects.toThrow(/Wrong passphrase/);
  });
});
