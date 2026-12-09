import { describe, expect, it } from "vitest";
import { fromTomTom, searchPlaces, tomtomUrl, type TomTomResult } from "@/lib/geocode";

const poi: TomTomResult = {
  type: "POI",
  id: "abc123",
  position: { lat: 35.6586, lon: 139.7454 },
  poi: { name: "Tokyo Tower", categories: ["important tourist attraction", "tower"] },
  address: {
    municipality: "Minato",
    countrySubdivision: "Tokyo",
    country: "Japan",
    countryCode: "JP",
    freeformAddress: "4-2-8 Shibakoen, Minato, Tokyo 105-0011",
  },
};

const city: TomTomResult = {
  type: "Geography",
  id: "g1",
  entityType: "Municipality",
  position: { lat: 41.0082, lon: 28.9784 },
  address: { municipality: "Istanbul", countrySubdivision: "Istanbul", country: "Türkiye", countryCode: "TR", freeformAddress: "Istanbul" },
};

describe("TomTom → GeoResult", () => {
  it("takes a POI's name, freeform address, country code and city", () => {
    expect(fromTomTom(poi)).toMatchObject({
      id: "tabc123",
      name: "Tokyo Tower",
      label: "Tokyo Tower, Minato, Tokyo, Japan",
      lat: 35.6586,
      lng: 139.7454,
      countryCode: "JP",
      city: "Minato",
      address: "4-2-8 Shibakoen, Minato, Tokyo 105-0011",
      kind: "important tourist attraction",
    });
  });

  it("names a city by its municipality and doesn't repeat it in the label", () => {
    const r = fromTomTom(city)!;
    expect(r.name).toBe("Istanbul");
    expect(r.label).toBe("Istanbul, Türkiye");
    expect(r.city).toBe("Istanbul");
    expect(r.kind).toBe("municipality");
  });

  it("names a street address by the first part of its freeform address", () => {
    const r = fromTomTom({
      type: "Point Address",
      id: "a1",
      position: { lat: 52.37, lon: 4.89 },
      address: { municipality: "Amsterdam", country: "Netherlands", countryCode: "nl", freeformAddress: "Damrak 1, 1012 LG Amsterdam" },
    })!;
    expect(r.name).toBe("Damrak 1");
    expect(r.countryCode).toBe("NL");
    expect(r.kind).toBe("point address");
  });

  it("drops a result with no name or no position", () => {
    expect(fromTomTom({ type: "POI", id: "x", position: { lat: 1, lon: 2 } })).toBeNull();
    expect(fromTomTom({ ...poi, position: { lat: NaN, lon: 2 } })).toBeNull();
  });
});

describe("TomTom request", () => {
  it("maps layer=city, country and lat/lng to a municipality search, countrySet and a bias", () => {
    const url = tomtomUrl({ q: "san fr", layer: "city", country: "us", lat: 37.7, lng: -122.4 }, "KEY");
    expect(url.pathname).toBe("/search/2/search/san%20fr.json");
    expect(url.searchParams.get("typeahead")).toBe("true");
    expect(url.searchParams.get("idxSet")).toBe("Geo");
    expect(url.searchParams.get("entityTypeSet")).toBe("Municipality");
    expect(url.searchParams.get("countrySet")).toBe("US");
    expect(url.searchParams.get("lat")).toBe("37.7");
    expect(url.searchParams.get("lon")).toBe("-122.4");
  });

  it("searches every kind of place by default and escapes slashes in the query", () => {
    const url = tomtomUrl({ q: "café 1/2", layer: "any" }, "KEY");
    expect(url.pathname).toBe("/search/2/search/caf%C3%A9%201%2F2.json");
    expect(url.searchParams.has("idxSet")).toBe(false);
    expect(url.searchParams.has("countrySet")).toBe(false);
  });
});

/** A fake fetch that answers per host and records which hosts were asked. */
function fakeFetch(answers: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = [];
  const fetcher = async (url: URL) => {
    calls.push(url.hostname);
    const answer = answers[url.hostname];
    if (!answer) throw new Error(`unexpected ${url.hostname}`);
    return answer();
  };
  return { fetcher, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const photonBody = {
  features: [{ geometry: { coordinates: [139.7454, 35.6586] }, properties: { osm_type: "N", osm_id: 1, name: "Tokyo Tower", city: "Tokyo", country: "Japan", countrycode: "jp" } }],
};
const nominatimBody = [{ place_id: 9, name: "Tokyo Tower", display_name: "Tokyo Tower, Minato, Tokyo, Japan", lat: "35.65", lon: "139.74", address: { country_code: "jp" } }];
const q = { q: "tokyo tower", layer: "any" as const };
const quiet = { log: () => {} };

describe("fallback", () => {
  it("answers from TomTom when it has results", async () => {
    const { fetcher, calls } = fakeFetch({ "api.tomtom.com": () => json({ results: [poi] }) });
    const out = await searchPlaces(q, { tomtomKey: "KEY", fetcher, ...quiet });
    expect(out.provider).toBe("tomtom");
    expect(out.results[0]!.name).toBe("Tokyo Tower");
    expect(calls).toEqual(["api.tomtom.com"]);
  });

  it.each([403, 429, 500])("falls back to Photon when TomTom returns %i", async (status) => {
    const { fetcher, calls } = fakeFetch({
      "api.tomtom.com": () => json({ errorText: "nope" }, status),
      "photon.komoot.io": () => json(photonBody),
    });
    const out = await searchPlaces(q, { tomtomKey: "KEY", fetcher, ...quiet });
    expect(out.provider).toBe("photon");
    expect(out.results[0]!.id).toBe("N1");
    expect(calls).toEqual(["api.tomtom.com", "photon.komoot.io"]);
  });

  it("falls back when TomTom times out or the network fails", async () => {
    const { fetcher } = fakeFetch({
      "api.tomtom.com": () => Promise.reject(new DOMException("timed out", "TimeoutError")),
      "photon.komoot.io": () => json(photonBody),
    });
    expect((await searchPlaces(q, { tomtomKey: "KEY", fetcher, ...quiet })).provider).toBe("photon");
  });

  it("skips TomTom when no key is set", async () => {
    const { fetcher, calls } = fakeFetch({ "photon.komoot.io": () => json(photonBody) });
    expect((await searchPlaces(q, { fetcher, ...quiet })).provider).toBe("photon");
    expect(calls).toEqual(["photon.komoot.io"]);
  });

  it("goes on to Nominatim when Photon fails too", async () => {
    const { fetcher, calls } = fakeFetch({
      "api.tomtom.com": () => json({}, 403),
      "photon.komoot.io": () => json({}, 502),
      "nominatim.openstreetmap.org": () => json(nominatimBody),
    });
    const out = await searchPlaces(q, { tomtomKey: "KEY", fetcher, ...quiet });
    expect(out.provider).toBe("nominatim");
    expect(out.results[0]!.countryCode).toBe("JP");
    expect(calls).toEqual(["api.tomtom.com", "photon.komoot.io", "nominatim.openstreetmap.org"]);
  });

  it("says search is unavailable when every provider fails", async () => {
    const { fetcher } = fakeFetch({
      "api.tomtom.com": () => json({}, 429),
      "photon.komoot.io": () => json({}, 502),
      "nominatim.openstreetmap.org": () => json({}, 503),
    });
    const out = await searchPlaces(q, { tomtomKey: "KEY", fetcher, ...quiet });
    expect(out).toMatchObject({ results: [], provider: null });
    expect(out.error).toMatch(/unavailable/);
  });

  it("drops results from other countries when a country is set", async () => {
    const { fetcher } = fakeFetch({
      "api.tomtom.com": () => json({ results: [{ ...city, address: { ...city.address, countryCode: "GR" } }] }),
      "photon.komoot.io": () => json(photonBody),
    });
    const out = await searchPlaces({ q: "istanbul", layer: "city", country: "JP" }, { tomtomKey: "KEY", fetcher, ...quiet });
    expect(out.provider).toBe("photon");
    expect(out.results.every((r) => r.countryCode === "JP")).toBe(true);
  });
});
