import { describe, expect, it, vi } from "vitest";
import { LIMITS, Meter, QuotaError, hourStart, providerOfUrl, type Limit, type Provider, type UsageRow, type UsageStore } from "@/lib/enrichment/meter";
import { MAX_KM, geocodeCity, geocodePlace, pickNear, type GeoSearches } from "@/lib/enrichment/geocode-place";
import { MAX_ATTEMPTS, RETRY_AFTER_MS, cityRanks, countryRanks, isDue, isFailed, nextTracking, pickBatch } from "@/lib/enrichment/queue";
import { ProviderError, type GeoResult } from "@/lib/geocode";

const T0 = Date.UTC(2037, 0, 10, 12, 30);

function fakeStore(rows: UsageRow[] = []) {
  const bumps: { provider: Provider; hour: string; calls: number }[] = [];
  const store: UsageStore = {
    load: async (since) => rows.filter((r) => r.hour >= since),
    bump: async (provider, hour, calls) => {
      bumps.push({ provider, hour, calls });
    },
  };
  return { store, bumps };
}

function clock(start = T0) {
  let t = start;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      t += ms;
    },
    advance: (ms: number) => (t += ms),
    sleeps,
  };
}

const tiny = (over: Partial<Record<Provider, Limit>>) => ({ ...LIMITS, ...over }) as Record<Provider, Limit>;

describe("Meter: daily cap", () => {
  it("counts today's stored usage and refuses at the cap", async () => {
    const c = clock();
    const { store, bumps } = fakeStore([
      { hour: hourStart(T0 - 3_600_000), provider: "tomtom", calls: 7 },
      { hour: hourStart(T0 - 86_400_000), provider: "tomtom", calls: 999 }, // yesterday: ignored
    ]);
    const m = await new Meter(store, { now: c.now, sleep: c.sleep, limits: tiny({ tomtom: { daily: 9, minIntervalMs: 0 } }) }).init();
    expect(m.used("tomtom").today).toBe(7);
    await m.take("tomtom");
    await m.take("tomtom");
    expect(m.canUse("tomtom")).toBe(false);
    await expect(m.take("tomtom")).rejects.toBeInstanceOf(QuotaError);
    expect(m.blocked.has("tomtom")).toBe(true);
    expect(bumps).toEqual([
      { provider: "tomtom", hour: hourStart(T0), calls: 1 },
      { provider: "tomtom", hour: hourStart(T0), calls: 1 },
    ]);
  });

  it("starts a fresh count when the UTC day changes", async () => {
    const c = clock(Date.UTC(2037, 0, 10, 23, 59));
    const m = await new Meter(fakeStore().store, { now: c.now, sleep: c.sleep, limits: tiny({ photon: { daily: 1, minIntervalMs: 0 } }) }).init();
    await m.take("photon");
    expect(m.canUse("photon")).toBe(false);
    c.advance(2 * 60_000);
    expect(m.canUse("photon")).toBe(true);
  });

  it("enforces the hourly cap separately (Unsplash)", async () => {
    const c = clock();
    const m = await new Meter(fakeStore().store, { now: c.now, sleep: c.sleep, limits: tiny({ unsplash: { daily: 100, hourly: 2, minIntervalMs: 0 } }) }).init();
    await m.take("unsplash");
    await m.take("unsplash");
    expect(m.canUse("unsplash")).toBe(false);
    c.advance(60 * 60_000);
    expect(m.canUse("unsplash")).toBe(true);
    expect(m.used("unsplash").today).toBe(2);
  });

  it("spaces calls by the provider's minimum interval (Nominatim: over 1 s)", async () => {
    const c = clock();
    const m = await new Meter(fakeStore().store, { now: c.now, sleep: c.sleep }).init();
    await m.take("nominatim");
    await m.take("nominatim");
    await m.take("nominatim");
    expect(c.sleeps).toEqual([LIMITS.nominatim.minIntervalMs, LIMITS.nominatim.minIntervalMs]);
    expect(LIMITS.nominatim.minIntervalMs).toBeGreaterThanOrEqual(1000);
  });

  it("the metered fetch counts provider hosts, ignores image CDNs and stops a provider after 429", async () => {
    const c = clock();
    const m = await new Meter(fakeStore().store, { now: c.now, sleep: c.sleep }).init();
    const base = vi.fn(async (u: string | URL) => new Response("{}", { status: String(u).includes("photon") ? 429 : 200 }));
    const f = m.fetcher(base);
    await f("https://images.unsplash.com/photo.jpg");
    expect(m.used("unsplash").today).toBe(0);
    await f("https://photon.komoot.io/api/?q=x");
    expect(m.used("photon").today).toBe(1);
    expect(m.isLimited("photon")).toBe(true);
    await expect(f("https://photon.komoot.io/api/?q=y")).rejects.toBeInstanceOf(QuotaError);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("maps hosts to providers", () => {
    expect(providerOfUrl("https://api.tomtom.com/search/2/search/x.json")).toBe("tomtom");
    expect(providerOfUrl("https://upload.wikimedia.org/a.jpg")).toBe("wikimedia");
    expect(providerOfUrl("https://fastly.4sqi.net/img/x.jpg")).toBeNull();
    expect(providerOfUrl("not a url")).toBeNull();
  });
});

const r = (lat: number, lng: number, countryCode: string | null = "TR", address = "addr"): GeoResult => ({
  id: `${lat},${lng}`,
  name: "x",
  label: "x",
  lat,
  lng,
  countryCode,
  city: null,
  address,
  kind: null,
});
const ISTANBUL = { lat: 41.0082, lng: 28.9784 };

describe("50 km check", () => {
  it("accepts a result inside the radius and rejects one outside it", () => {
    expect(pickNear([r(41.2, 29.0)], ISTANBUL, "TR")?.result.lat).toBe(41.2); // ~21 km
    expect(pickNear([r(39.9, 32.85)], ISTANBUL, "TR")).toBeNull(); // Ankara, ~350 km
    expect(MAX_KM).toBe(50);
  });

  it("skips results far away or in another country and takes the first good one", () => {
    const hit = pickNear([r(39.9, 32.85), r(41.05, 28.95, "GR"), r(41.03, 28.98), r(41.01, 28.97)], ISTANBUL, "tr");
    expect(hit?.result.lat).toBe(41.03);
    expect(hit!.km).toBeLessThan(5);
  });

  it("works at the edge: 49 km passes, 51 km fails", () => {
    const dLat = 1 / 111.195; // ~1 km of latitude
    expect(pickNear([r(ISTANBUL.lat + 49 * dLat, ISTANBUL.lng)], ISTANBUL, null)).not.toBeNull();
    expect(pickNear([r(ISTANBUL.lat + 51 * dLat, ISTANBUL.lng)], ISTANBUL, null)).toBeNull();
  });
});

describe("geocodePlace", () => {
  const job = { name: "Hagia Sophia", city: "Istanbul", countryName: "Türkiye", countryCode: "TR", center: ISTANBUL };
  const meter = async (limits?: Partial<Record<Provider, Limit>>) => {
    const c = clock();
    return new Meter(fakeStore().store, { now: c.now, sleep: c.sleep, limits: limits ? tiny(limits) : undefined }).init();
  };

  it("sends name, city and country with the city as bias and the country as filter", async () => {
    const tomtom = vi.fn(async () => [r(41.0086, 28.98)]);
    const out = await geocodePlace(job, await meter(), { tomtom, photon: vi.fn(), nominatim: vi.fn() });
    expect(out).toMatchObject({ status: "found", provider: "tomtom", lat: 41.0086, address: "addr" });
    expect(tomtom).toHaveBeenCalledWith({ q: "Hagia Sophia, Istanbul, Türkiye", layer: "any", country: "TR", lat: ISTANBUL.lat, lng: ISTANBUL.lng }, expect.any(Function));
  });

  it("falls through to Photon when TomTom's answers are too far, and to Nominatim on a 429", async () => {
    const m = await meter();
    const s: GeoSearches = {
      tomtom: async () => [r(39.9, 32.85)],
      photon: async () => {
        throw new ProviderError("photon", 429, "Photon 429");
      },
      nominatim: async () => [r(41.01, 28.97)],
    };
    expect(await geocodePlace(job, m, s)).toMatchObject({ status: "found", provider: "nominatim" });
    expect(m.isLimited("photon")).toBe(true);
  });

  it("is not_found (final) when every provider answered but nothing is within 50 km", async () => {
    const far = async () => [r(39.9, 32.85)];
    const out = await geocodePlace(job, await meter(), { tomtom: far, photon: far, nominatim: far });
    expect(out.status).toBe("not_found");
    expect(out.status === "not_found" && out.reason).toMatch(/km from Istanbul/);
  });

  it("is error (retried later) when a provider was capped or down, not a real miss", async () => {
    const empty = async () => [];
    const out = await geocodePlace(job, await meter({ tomtom: { daily: 0, minIntervalMs: 0 } }), { tomtom: empty, photon: empty, nominatim: empty });
    expect(out).toEqual({ status: "error", reason: "tomtom capped" });
  });

  it("skips TomTom without a key", async () => {
    const photon = vi.fn(async () => [r(41.0, 28.97)]);
    expect(await geocodePlace(job, await meter(), { tomtom: null, photon, nominatim: vi.fn() })).toMatchObject({ provider: "photon" });
  });

  it("finds a city's own coordinates in its country", async () => {
    const m = await meter();
    const s: GeoSearches = { tomtom: null, photon: async () => [r(10, 10, "US"), r(41, 29, "TR")], nominatim: async () => [] };
    expect(await geocodeCity({ name: "Istanbul", countryName: "Türkiye", countryCode: "TR" }, m, s)).toEqual({ lat: 41, lng: 29 });
    expect(await geocodeCity({ name: "Nowhere", countryName: null, countryCode: "TR" }, m, { tomtom: null, photon: async () => [], nominatim: async () => [] })).toBe("not_found");
  });
});

describe("batching and retries", () => {
  const now = T0;
  const fresh = { status: null, attempts: 0, checkedAt: null };

  it("retries an error after the wait, up to the attempt limit; found and not_found are final", () => {
    expect(isDue(fresh, now)).toBe(true);
    expect(isDue({ status: "found", attempts: 1, checkedAt: null }, now)).toBe(false);
    expect(isDue({ status: "not_found", attempts: 1, checkedAt: null }, now)).toBe(false);
    const recent = new Date(now - RETRY_AFTER_MS + 1000).toISOString();
    const old = new Date(now - RETRY_AFTER_MS).toISOString();
    expect(isDue({ status: "error", attempts: 1, checkedAt: recent }, now)).toBe(false);
    expect(isDue({ status: "error", attempts: 1, checkedAt: old }, now)).toBe(true);
    expect(isDue({ status: "error", attempts: MAX_ATTEMPTS, checkedAt: old }, now)).toBe(false);
    expect(isFailed({ status: "error", attempts: MAX_ATTEMPTS, checkedAt: old })).toBe(true);
    expect(isFailed({ status: "not_found", attempts: 1, checkedAt: null })).toBe(true);
  });

  it("records attempts and keeps the reason only for misses", () => {
    expect(nextTracking(2, "error", "x".repeat(600), now)).toMatchObject({ status: "error", attempts: 3 });
    expect(nextTracking(2, "error", "x".repeat(600), now).error).toHaveLength(500);
    expect(nextTracking(0, "found", "ignored", now).error).toBeNull();
  });

  it("orders by the route: trips by start date, countries and cities by order_index", () => {
    const trips = [
      { id: "later", start_date: "2038-01-01", created_at: "2026-01-01" },
      { id: "tour", start_date: "2037-01-01", created_at: "2026-02-01" },
      { id: "undated", start_date: null, created_at: "2025-01-01" },
    ];
    const countries = [
      { id: "fr", trip_id: "tour", order_index: 2 },
      { id: "x", trip_id: "undated", order_index: 0 },
      { id: "jp", trip_id: "later", order_index: 0 },
      { id: "tr", trip_id: "tour", order_index: 1 },
    ];
    const cr = countryRanks(trips, countries);
    expect([...cr.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id)).toEqual(["tr", "fr", "jp", "x"]);
    const ci = cityRanks(cr, [
      { id: "paris", trip_country_id: "fr", order_index: 0 },
      { id: "izmir", trip_country_id: "tr", order_index: 5 },
      { id: "ist", trip_country_id: "tr", order_index: 1 },
    ]);
    expect([...ci.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id)).toEqual(["ist", "izmir", "paris"]);
  });

  it("takes only the batch size of due rows, best rank first", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, rank: 40 - i, t: i % 10 === 0 ? { status: "not_found", attempts: 1, checkedAt: null } : fresh }));
    const batch = pickBatch(rows, (x) => x.rank, (x) => x.t, 25, now);
    expect(batch).toHaveLength(25);
    expect(batch[0]!.id).toBe("p39");
    expect(batch.some((b) => b.id === "p30" || b.id === "p20")).toBe(false);
    expect(pickBatch(rows, (x) => x.rank, (x) => x.t, 0, now)).toEqual([]);
  });
});
