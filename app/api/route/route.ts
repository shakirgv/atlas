import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, apiUser } from "@/lib/server/api";
import { legKey, type RouteResult } from "@/lib/day-schedule";

const point = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]);
const body = z.object({
  legs: z
    .array(z.object({ from: point, to: point, mode: z.enum(["pedestrian", "car"]) }))
    .min(1)
    .max(25),
});

/** Answers kept on this server instance; the browser keeps its own copy too. */
const cache = new Map<string, { at: number; result: RouteResult | null }>();
const TTL = 1000 * 60 * 60 * 24 * 7;
const MAX_POINTS = 150;

/** Every nth point, so a path stays small enough to store in the browser. */
function thin(points: { latitude: number; longitude: number }[]): [number, number][] {
  const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
  const out: [number, number][] = [];
  for (let i = 0; i < points.length; i += step) out.push([+points[i]!.longitude.toFixed(5), +points[i]!.latitude.toFixed(5)]);
  const last = points.at(-1);
  if (last && (out.length < 2 || out.at(-1)![0] !== +last.longitude.toFixed(5))) out.push([+last.longitude.toFixed(5), +last.latitude.toFixed(5)]);
  return out;
}

/** What each key and service answered last, by name only, so a missing permission can be traced. */
const tried = new Map<string, number | string>();
let lastStatus: number | null = null;
let lastDetail = "";

type Service = "genesis" | "orbis";
/** Keys by name, in order: a dedicated routing key first. A key without the Routing API (403) hands over to the next. */
const routingKeys = () => {
  const named = [
    ["TOMTOM_ROUTING_KEY", process.env.TOMTOM_ROUTING_KEY],
    ["TOMTOM_API_KEY", process.env.TOMTOM_API_KEY],
    ["NEXT_PUBLIC_TOMTOM_MAP_KEY", process.env.NEXT_PUBLIC_TOMTOM_MAP_KEY],
  ] as const;
  const seen = new Set<string>();
  return named.flatMap(([name, v]) => {
    const key = v?.trim();
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ name, key }];
  });
};
/** Each key on the classic Routing API, then on Orbis: keys made in TomTom's newer portal may only have Orbis. */
const candidates = () => routingKeys().flatMap((k) => (["genesis", "orbis"] as const).map((service) => ({ ...k, service })));
let working = 0;

async function routeAny(from: [number, number], to: [number, number], mode: "pedestrian" | "car"): Promise<RouteResult | null> {
  const list = candidates();
  for (let i = working; i < list.length; i++) {
    const c = list[i]!;
    try {
      const r = await route(c.key, c.service, from, to, mode);
      tried.set(`${c.name}/${c.service}`, 200);
      working = i;
      return r;
    } catch (e) {
      const status = Number((e as Error).message);
      if (status) tried.set(`${c.name}/${c.service}`, status === 400 && lastDetail ? `400 ${lastDetail}` : status);
      // Refused or not understood: the next key or service may work. Anything else (a limit, a timeout) is final for now.
      if (![400, 401, 403, 404].includes(status) || i === list.length - 1) throw e;
    }
  }
  throw new Error("no key");
}

async function route(key: string, service: Service, from: [number, number], to: [number, number], mode: "pedestrian" | "car"): Promise<RouteResult | null> {
  const locs = `${from[0]},${from[1]}:${to[0]},${to[1]}`;
  const url =
    service === "genesis"
      ? `https://api.tomtom.com/routing/1/calculateRoute/${locs}/json?key=${key}&travelMode=${mode}&routeType=fastest&traffic=false&routeRepresentation=polyline`
      : `https://api.tomtom.com/maps/orbis/routing/calculateRoute/${locs}/json?key=${key}&apiVersion=2&travelMode=${mode}&routeRepresentation=polyline`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store" });
  if (!res.ok) {
    lastStatus = res.status;
    // A request the service doesn't understand says why; kept short, it never holds the key.
    if (res.status === 400) lastDetail = (await res.text().catch(() => "")).replace(/key=[^&\s"]+/g, "key=…").slice(0, 300);
    throw new Error(String(res.status));
  }
  const json = (await res.json()) as { routes?: { summary: { lengthInMeters: number; travelTimeInSeconds: number }; legs?: { points?: { latitude: number; longitude: number }[] }[] }[] };
  const r = json.routes?.[0];
  if (!r) return null;
  const points = (r.legs ?? []).flatMap((l) => l.points ?? []);
  return { minutes: Math.max(1, Math.round(r.summary.travelTimeInSeconds / 60)), meters: r.summary.lengthInMeters, path: points.length > 1 ? thin(points) : null };
}

/**
 * POST /api/route { legs: [{ from: [lat, lng], to: [lat, lng], mode }] } → { results: (RouteResult | null)[] }.
 * TomTom Routing: walking or driving only (it has no public transport). The day's legs come in one call.
 */
export async function POST(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  try {
    const { legs } = body.parse(await req.json());
    if (!routingKeys().length) return NextResponse.json({ results: legs.map(() => null), error: tr("errors.server.route.routingIsNotSetUp") });
    // `failed` marks answers that were not real "no route" answers (limits, timeouts): the browser doesn't keep them.
    const failed: boolean[] = legs.map(() => false);
    const results = await Promise.all(
      legs.map(async (l, i) => {
        const k = legKey({ lat: l.from[0], lng: l.from[1] }, { lat: l.to[0], lng: l.to[1] }, l.mode);
        const hit = cache.get(k);
        if (hit && Date.now() - hit.at < TTL) return hit.result;
        try {
          const result = await routeAny(l.from, l.to, l.mode);
          // A failure (a limit hit, a timeout) is asked again next time.
          if (result) cache.set(k, { at: Date.now(), result });
          return result;
        } catch {
          failed[i] = true;
          return null;
        }
      }),
    );
    const refused = failed.some(Boolean);
    return NextResponse.json({ results, failed, ...(refused && lastStatus ? { upstream: lastStatus, tried: Object.fromEntries(tried) } : {}) });
  } catch (e) {
    return apiError(e);
  }
}
