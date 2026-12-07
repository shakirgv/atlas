/**
 * Counts calls to each outside provider during background enrichment, keeps them under a daily (and for
 * Unsplash an hourly) cap, spaces requests out, and stops using a provider for the rest of a run once it
 * answers 429 (or 403, which TomTom and Unsplash send when a quota is used up).
 *
 * Counts are kept per UTC hour in `enrichment_usage` through a small store interface, so tests run on a fake.
 */

export type Provider = "tomtom" | "photon" | "nominatim" | "unsplash" | "foursquare" | "wikimedia";
export const PROVIDERS: Provider[] = ["tomtom", "photon", "nominatim", "unsplash", "foursquare", "wikimedia"];

export type Limit = { daily: number; hourly?: number; minIntervalMs: number };

/**
 * The background job's share of each free tier. The app's own searches (typing a place, the cover picker)
 * are not counted here, which is why these stay well below the providers' limits.
 */
export const LIMITS: Record<Provider, Limit> = {
  // TomTom Search free tier: 2,500 requests a day and 5 per second. Leaves 1,000 for typing in the app.
  tomtom: { daily: 1500, minIntervalMs: 250 },
  // Photon (komoot) has no published quota; fair use. One a second.
  photon: { daily: 1000, minIntervalMs: 1000 },
  // Nominatim usage policy: at most 1 request a second, no heavy bulk geocoding, a real User-Agent.
  nominatim: { daily: 500, minIntervalMs: 1100 },
  // Unsplash demo apps: 50 requests an hour. Each cover is a search plus the required download ping.
  unsplash: { daily: 600, hourly: 40, minIntervalMs: 0 },
  // Foursquare: a search plus a photos call per place; kept small to stay in the monthly free credit.
  foursquare: { daily: 300, minIntervalMs: 200 },
  // Wikipedia / Commons: no quota, but be polite.
  wikimedia: { daily: 3000, minIntervalMs: 100 },
};

const HOSTS: Record<string, Provider> = {
  "api.tomtom.com": "tomtom",
  "photon.komoot.io": "photon",
  "nominatim.openstreetmap.org": "nominatim",
  "api.unsplash.com": "unsplash",
  "places-api.foursquare.com": "foursquare",
  "en.wikipedia.org": "wikimedia",
  "commons.wikimedia.org": "wikimedia",
  "upload.wikimedia.org": "wikimedia",
};

/** Which counted provider a URL belongs to; image CDNs (images.unsplash.com, fastly.4sqi.net) aren't API calls. */
export function providerOfUrl(url: string | URL): Provider | null {
  try {
    return HOSTS[new URL(url).hostname] ?? null;
  } catch {
    return null;
  }
}

export class QuotaError extends Error {
  constructor(readonly provider: Provider) {
    super(`${provider} cap reached`);
  }
}

export type UsageRow = { hour: string; provider: string; calls: number };
export interface UsageStore {
  /** Rows for hours at or after `since` (ISO). */
  load(since: string): Promise<UsageRow[]>;
  bump(provider: Provider, hour: string, calls: number): Promise<void>;
}

export const hourStart = (ms: number) => new Date(Math.floor(ms / 3_600_000) * 3_600_000).toISOString();
export const dayStart = (ms: number) => new Date(Math.floor(ms / 86_400_000) * 86_400_000).toISOString();

type Fetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

export class Meter {
  private today = new Map<Provider, number>();
  private thisHour = new Map<Provider, number>();
  private last = new Map<Provider, number>();
  private limited = new Set<Provider>();
  /** Providers that refused (cap or rate limit) since the last `resetBlocked()`. */
  readonly blocked = new Set<Provider>();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  readonly limits: Record<Provider, Limit>;
  private hourKey = "";
  private dayKey = "";

  constructor(
    private readonly store: UsageStore,
    opts: { now?: () => number; sleep?: (ms: number) => Promise<void>; limits?: Record<Provider, Limit> } = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.limits = opts.limits ?? LIMITS;
  }

  /** Load today's counts. */
  async init() {
    const now = this.now();
    this.dayKey = dayStart(now);
    this.hourKey = hourStart(now);
    this.today.clear();
    this.thisHour.clear();
    for (const r of await this.store.load(this.dayKey)) {
      const p = r.provider as Provider;
      if (!PROVIDERS.includes(p)) continue;
      this.today.set(p, (this.today.get(p) ?? 0) + r.calls);
      if (new Date(r.hour).toISOString() === this.hourKey) this.thisHour.set(p, (this.thisHour.get(p) ?? 0) + r.calls);
    }
    return this;
  }

  private roll() {
    const now = this.now();
    const d = dayStart(now);
    const h = hourStart(now);
    if (d !== this.dayKey) {
      this.dayKey = d;
      this.today.clear();
    }
    if (h !== this.hourKey) {
      this.hourKey = h;
      this.thisHour.clear();
    }
  }

  used(p: Provider) {
    this.roll();
    return { today: this.today.get(p) ?? 0, hour: this.thisHour.get(p) ?? 0 };
  }

  canUse(p: Provider) {
    if (this.limited.has(p)) return false;
    const l = this.limits[p];
    const u = this.used(p);
    return u.today < l.daily && (l.hourly === undefined || u.hour < l.hourly);
  }

  /** Stop using a provider for the rest of this run (it answered 429, or a quota 403). */
  markLimited(p: Provider) {
    this.limited.add(p);
    this.blocked.add(p);
  }

  isLimited(p: Provider) {
    return this.limited.has(p);
  }

  resetBlocked() {
    this.blocked.clear();
  }

  /** Reserve one call: throws QuotaError at the cap, otherwise waits out the provider's spacing and counts it. */
  async take(p: Provider) {
    if (!this.canUse(p)) {
      this.blocked.add(p);
      throw new QuotaError(p);
    }
    const gap = this.limits[p].minIntervalMs - (this.now() - (this.last.get(p) ?? -Infinity));
    if (gap > 0) await this.sleep(gap);
    this.last.set(p, this.now());
    this.roll();
    this.today.set(p, (this.today.get(p) ?? 0) + 1);
    this.thisHour.set(p, (this.thisHour.get(p) ?? 0) + 1);
    await this.store.bump(p, this.hourKey, 1);
  }

  /** A fetch that meters calls to known providers and notices rate limits. Other hosts pass straight through. */
  fetcher(base: Fetch = fetch): Fetch {
    return async (input, init) => {
      const p = providerOfUrl(input);
      if (p) await this.take(p);
      const res = await base(input, init);
      if (p && (res.status === 429 || (res.status === 403 && (p === "tomtom" || p === "unsplash")))) this.markLimited(p);
      return res;
    };
  }
}
