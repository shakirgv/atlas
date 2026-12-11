"use server";
import { tr } from "@/lib/i18n";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createAdminClient, isSharingEnabled } from "@/lib/supabase/admin";
import { LIMITS } from "@/lib/enrichment/meter";
import { fail, ok } from "@/actions/_util";
import type { ActionResult } from "@/lib/types";

/**
 * Settings → Integrations. Only "configured / missing" ever leaves the server: never a key, not even a
 * part of one. A test makes one tiny read-only call and reports ok or the HTTP status.
 */
const SERVICES = ["supabase_admin", "anthropic", "tomtom", "tomtom_map", "unsplash", "foursquare", "wikimedia", "frankfurter", "open_meteo", "nager", "ticketmaster", "instagram", "cron"] as const;
export type ServiceId = (typeof SERVICES)[number];

export type IntegrationRow = {
  id: ServiceId;
  name: string;
  /** What works with it, or what is off without it. */
  uses: string;
  offWithout: string | null;
  configured: boolean;
  /** Keyless public services are always "configured". */
  keyless: boolean;
  testable: boolean;
  /** Enrichment provider key in enrichment_usage, when calls are metered. */
  usage: { today: number; daily: number; lastCallAt: string | null } | null;
};

const env = (k: string) => Boolean(process.env[k]?.trim());

const META: Record<ServiceId, { name: string; uses: string; offWithout: string | null; keys: string[]; testable: boolean; provider?: keyof typeof LIMITS }> = {
  supabase_admin: { name: "Supabase service role", uses: "Share links, background enrichment, recovery codes, activity log, storage totals.", offWithout: "Share links, background enrichment, recovery codes and the device list are off.", keys: ["SUPABASE_SERVICE_ROLE_KEY"], testable: true },
  anthropic: { name: "Claude API (Anthropic)", uses: "Atlas AI chat, document and booking extraction, language AI.", offWithout: "Every AI feature is off.", keys: ["ANTHROPIC_API_KEY"], testable: true },
  tomtom: { name: "TomTom Search & Routing", uses: "Place search, coordinates and route times.", offWithout: "Place search falls back to Photon and Nominatim; route times are estimated.", keys: ["TOMTOM_API_KEY"], testable: true, provider: "tomtom" },
  tomtom_map: { name: "TomTom map tiles", uses: "Every map.", offWithout: "Maps don't load.", keys: ["NEXT_PUBLIC_TOMTOM_MAP_KEY"], testable: false },
  unsplash: { name: "Unsplash", uses: "Country and city cover photos.", offWithout: "Country and city covers come from Wikimedia only.", keys: ["UNSPLASH_ACCESS_KEY"], testable: true, provider: "unsplash" },
  foursquare: { name: "Foursquare Places", uses: "Place cover photos.", offWithout: "Place covers come from Wikipedia only.", keys: ["FOURSQUARE_API_KEY"], testable: true, provider: "foursquare" },
  wikimedia: { name: "Wikipedia & Commons", uses: "Cover photo fallback. No key needed.", offWithout: null, keys: [], testable: true, provider: "wikimedia" },
  frankfurter: { name: "Frankfurter exchange rates", uses: "Currency conversion and historical rates. No key needed.", offWithout: null, keys: [], testable: true },
  open_meteo: { name: "Open-Meteo weather", uses: "Forecasts and climate averages. No key needed.", offWithout: null, keys: [], testable: true },
  nager: { name: "Nager.Date public holidays", uses: "Public holidays on trip days and in Events. No key needed.", offWithout: null, keys: [], testable: true },
  ticketmaster: { name: "Ticketmaster Discovery", uses: "Find events: concerts, sports, arts and family events near a trip city.", offWithout: "Find events (Ticketmaster) is hidden; holidays, AI and manual events still work.", keys: ["TICKETMASTER_API_KEY"], testable: true },
  instagram: { name: "Instagram oEmbed", uses: "Captions and thumbnails of Instagram links saved to Inspiration.", offWithout: "Instagram links save without a caption: paste it or add a screenshot.", keys: ["INSTAGRAM_OEMBED_TOKEN"], testable: false },
  cron: { name: "Scheduled jobs", uses: "The hourly enrichment job and daily clean-ups.", offWithout: "The hourly job refuses to run; use Run a batch now instead.", keys: ["CRON_SECRET"], testable: false },
};

export async function listIntegrations(): Promise<ActionResult<IntegrationRow[]>> {
  try {
    await requireUser();
    const usage = new Map<string, { today: number; last: string | null }>();
    if (isSharingEnabled()) {
      const { data } = await createAdminClient().from("enrichment_usage").select("hour, provider, calls").gte("hour", new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString());
      for (const r of data ?? []) {
        const u = usage.get(r.provider) ?? { today: 0, last: null };
        u.today += r.calls;
        if (!u.last || r.hour > u.last) u.last = r.hour;
        usage.set(r.provider, u);
      }
    }
    return ok(
      SERVICES.map((id) => {
        const m = META[id];
        const u = m.provider ? usage.get(m.provider) : undefined;
        return {
          id,
          name: m.name,
          uses: m.uses,
          offWithout: m.offWithout,
          keyless: m.keys.length === 0,
          configured: m.keys.every(env),
          testable: m.testable,
          usage: m.provider ? { today: u?.today ?? 0, daily: LIMITS[m.provider].daily, lastCallAt: u?.last ?? null } : null,
        };
      }),
    );
  } catch (e) {
    return fail(e);
  }
}

async function ping(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "The key was rejected." : `The service answered ${res.status}.`);
}

/** One tiny read-only call. Errors name the HTTP status, never the key. */
export async function testIntegration(id: ServiceId): Promise<ActionResult<{ ms: number }>> {
  try {
    await requireUser();
    const sid = z.enum(SERVICES).parse(id);
    if (!META[sid].keys.every(env)) throw new Error(tr("errors.server.integrations.notConfigured"));
    const t0 = Date.now();
    const key = (k: string) => process.env[k]!.trim();
    switch (sid) {
      case "supabase_admin": {
        const { error } = await createAdminClient().from("enrichment_usage").select("hour").limit(1);
        if (error) throw new Error(tr("errors.server.integrations.theServiceRoleKeyWas"));
        break;
      }
      case "anthropic":
        await ping("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": key("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01" } });
        break;
      case "tomtom":
        await ping(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent("Paris")}.json?limit=1&key=${encodeURIComponent(key("TOMTOM_API_KEY"))}`);
        break;
      case "unsplash":
        await ping("https://api.unsplash.com/search/photos?query=paris&per_page=1", { headers: { Authorization: `Client-ID ${key("UNSPLASH_ACCESS_KEY")}`, "Accept-Version": "v1" } });
        break;
      case "foursquare":
        await ping("https://places-api.foursquare.com/places/search?query=louvre&near=Paris&limit=1&fields=fsq_place_id", { headers: { Authorization: `Bearer ${key("FOURSQUARE_API_KEY")}`, "X-Places-Api-Version": "2025-06-17", Accept: "application/json" } });
        break;
      case "wikimedia":
        await ping("https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json&origin=*", { headers: { "User-Agent": "Atlas travel dashboard" } });
        break;
      case "frankfurter":
        await ping("https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD").catch(() => ping("https://api.frankfurter.app/latest?from=EUR&to=USD"));
        break;
      case "open_meteo":
        await ping("https://api.open-meteo.com/v1/forecast?latitude=48.85&longitude=2.35&current=temperature_2m");
        break;
      case "nager":
        await ping("https://date.nager.at/api/v3/AvailableCountries");
        break;
      case "ticketmaster":
        await ping(`https://app.ticketmaster.com/discovery/v2/events.json?size=1&keyword=music&apikey=${encodeURIComponent(key("TICKETMASTER_API_KEY"))}`);
        break;
      default:
        throw new Error(tr("errors.server.integrations.thisOneCanTBe"));
    }
    return ok({ ms: Date.now() - t0 });
  } catch (e) {
    return fail(e);
  }
}
