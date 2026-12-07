import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  clearCoverCaches,
  findCover,
  foursquarePhotoUrl,
  foursquarePhotos,
  isAllowedFetchUrl,
  isAllowedImageUrl,
  isUnsplashDownloadLocation,
  looselyMatches,
  parseFoursquarePhotos,
  parseUnsplash,
  pickerCandidates,
  safeFetch,
  trackUnsplashDownload,
  unsplashSearch,
  type CoverTarget,
} from "@/lib/cover-sources";

// ------------------------------------------------------------------ fixtures

const unsplashResult = (id: string) => ({
  id,
  description: null,
  alt_description: `view ${id}`,
  urls: {
    raw: `https://images.unsplash.com/photo-${id}?ixid=x`,
    full: `https://images.unsplash.com/photo-${id}?ixid=x&q=85`,
    regular: `https://images.unsplash.com/photo-${id}?ixid=x&w=1080`,
    small: `https://images.unsplash.com/photo-${id}?ixid=x&w=400`,
  },
  links: { html: `https://unsplash.com/photos/${id}`, download_location: `https://api.unsplash.com/photos/${id}/download?ixid=x` },
  user: { name: "Jane Doe", username: "jane", links: { html: "https://unsplash.com/@jane" } },
});

const fsqPhoto = (id: string, width = 1600, height = 1200) => ({
  id,
  created_at: "2024-01-01T00:00:00.000Z",
  prefix: "https://fastly.4sqi.net/img/general/",
  suffix: `/${id}.jpg`,
  width,
  height,
});

const summaryJson = (title: string) => ({
  type: "standard",
  title,
  originalimage: { source: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${title.replace(/ /g, "_")}.jpg`, width: 2000, height: 1300 },
  thumbnail: { source: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${title.replace(/ /g, "_")}.jpg/320px.jpg` },
  content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title.replace(/ /g, "_")}` } },
});

const commonsJson = (titles: string[]) => ({
  query: {
    pages: Object.fromEntries(
      titles.map((t, i) => [
        String(i + 1),
        {
          title: `File:${t}.jpg`,
          index: i + 1,
          imageinfo: [
            {
              url: `https://upload.wikimedia.org/wikipedia/commons/1/12/${t}.jpg`,
              thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/1/12/${t}.jpg/640px.jpg`,
              mime: "image/jpeg",
              extmetadata: { Artist: { value: "<a>Someone</a>" }, LicenseShortName: { value: "CC BY-SA 4.0" } },
            },
          ],
        },
      ]),
    ),
  },
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Route = { match: (u: URL) => boolean; reply: (u: URL) => Response };

/** A fake fetch that answers by URL and records every call. */
function fakeFetch(routes: Route[]) {
  const calls: { url: URL; headers: Record<string, string> }[] = [];
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const r = routes.find((x) => x.match(url));
    return r ? r.reply(url) : json({}, 404);
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

const is = (host: string, path?: string | RegExp) => (u: URL) =>
  u.hostname === host && (path === undefined || (typeof path === "string" ? u.pathname === path : path.test(u.pathname)));

const unsplashOk: Route = { match: is("api.unsplash.com", "/search/photos"), reply: () => json({ total: 2, results: [unsplashResult("u1"), unsplashResult("u2")] }) };
const fsqSearchOk: Route = { match: is("places-api.foursquare.com", "/places/search"), reply: () => json({ results: [{ fsq_place_id: "fsq1", name: "Galata Tower" }] }) };
const fsqPhotosOk: Route = { match: is("places-api.foursquare.com", "/places/fsq1/photos"), reply: () => json([fsqPhoto("p1"), fsqPhoto("p2")]) };
const wikiSummaryOk: Route = {
  match: is("en.wikipedia.org", /^\/api\/rest_v1\/page\/summary\//),
  reply: (u) => json(summaryJson(decodeURIComponent(u.pathname.split("/").pop()!).replace(/_/g, " "))),
};
const wikiGeoOk: Route = {
  match: (u) => u.hostname === "en.wikipedia.org" && u.searchParams.get("list") === "geosearch",
  reply: () => json({ query: { geosearch: [{ title: "Istanbul Modern" }, { title: "Galata Tower" }] } }),
};
const commonsGeoOk: Route = {
  match: (u) => u.hostname === "commons.wikimedia.org" && u.searchParams.get("generator") === "geosearch",
  reply: () => json(commonsJson(["Near1", "Near2"])),
};
const commonsSearchOk: Route = {
  match: (u) => u.hostname === "commons.wikimedia.org" && u.searchParams.get("generator") === "search",
  reply: () => json(commonsJson(["Search1", "Search2", "Search3"])),
};

const hostsOf = (calls: { url: URL }[]) => calls.map((c) => c.url.hostname);

const country: CoverTarget = { kind: "country", queries: ["Tourism in Japan", "Tokyo"], label: "Japan" };
const city: CoverTarget = { kind: "city", queries: ["Kyoto, Japan", "Kyoto (city)", "Kyoto"], label: "Kyoto, Japan" };
const place: CoverTarget = {
  kind: "place",
  queries: ["Galata Tower, Istanbul", "Galata Tower"],
  label: "Galata Tower",
  place: { name: "Galata Tower", city: "Istanbul", lat: 41.0256, lng: 28.9744 },
};

beforeEach(() => {
  clearCoverCaches();
  vi.stubEnv("UNSPLASH_ACCESS_KEY", "");
  vi.stubEnv("FOURSQUARE_API_KEY", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// ------------------------------------------------------------------ allowlist

describe("URL allowlist", () => {
  it("downloads images only from Wikimedia, Unsplash and Foursquare image hosts over https", () => {
    expect(isAllowedImageUrl("https://upload.wikimedia.org/a.jpg")).toBe(true);
    expect(isAllowedImageUrl("https://images.unsplash.com/photo-1?ixid=x")).toBe(true);
    expect(isAllowedImageUrl("https://fastly.4sqi.net/img/general/original/1.jpg")).toBe(true);
    expect(isAllowedImageUrl("http://images.unsplash.com/photo-1")).toBe(false);
    expect(isAllowedImageUrl("https://evil.example.com/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("https://images.unsplash.com.evil.com/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("https://api.unsplash.com/photos/x")).toBe(false);
    expect(isAllowedImageUrl("https://user:pw@upload.wikimedia.org/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("https://upload.wikimedia.org:8443/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("not a url")).toBe(false);
  });

  it("lets the server call only the known APIs", async () => {
    expect(isAllowedFetchUrl("https://api.unsplash.com/search/photos")).toBe(true);
    expect(isAllowedFetchUrl("https://places-api.foursquare.com/places/search")).toBe(true);
    expect(isAllowedFetchUrl("https://en.wikipedia.org/w/api.php")).toBe(true);
    expect(isAllowedFetchUrl("https://localhost/")).toBe(false);
    expect(isAllowedFetchUrl("https://169.254.169.254/latest")).toBe(false);
    const calls = fakeFetch([]);
    await expect(safeFetch("https://evil.example.com/x")).rejects.toThrow("Blocked host");
    expect(calls).toHaveLength(0);
  });

  it("accepts only Unsplash's photo download-tracking URLs", () => {
    expect(isUnsplashDownloadLocation("https://api.unsplash.com/photos/abc_1-X/download?ixid=y")).toBe(true);
    expect(isUnsplashDownloadLocation("https://api.unsplash.com/search/photos")).toBe(false);
    expect(isUnsplashDownloadLocation("https://evil.com/photos/a/download")).toBe(false);
    expect(isUnsplashDownloadLocation("http://api.unsplash.com/photos/a/download")).toBe(false);
  });
});

// ------------------------------------------------------------------ parsing

describe("Unsplash parsing", () => {
  it("takes the full image, the small thumb, the credit with UTM links and the download location", () => {
    const [c] = parseUnsplash({ results: [unsplashResult("u1")] }, "Japan");
    expect(c).toEqual({
      url: "https://images.unsplash.com/photo-u1?ixid=x&q=85",
      thumb: "https://images.unsplash.com/photo-u1?ixid=x&w=400",
      title: "view u1",
      attribution:
        "Photo by Jane Doe on Unsplash · https://unsplash.com/@jane?utm_source=atlas&utm_medium=referral · https://unsplash.com/?utm_source=atlas&utm_medium=referral",
      downloadLocation: "https://api.unsplash.com/photos/u1/download?ixid=x",
    });
  });

  it("falls back to regular, builds a download location when missing, and drops foreign hosts", () => {
    const r = unsplashResult("u2");
    const list = parseUnsplash(
      {
        results: [
          { ...r, urls: { regular: r.urls.regular, small: r.urls.small }, links: { html: r.links.html } },
          { ...unsplashResult("bad"), urls: { full: "https://evil.example.com/x.jpg" } },
          { id: "", urls: r.urls },
        ],
      },
      "Kyoto",
    );
    expect(list).toHaveLength(1);
    expect(list[0].url).toBe(r.urls.regular);
    expect(list[0].downloadLocation).toBe("https://api.unsplash.com/photos/u2/download");
  });
});

describe("Foursquare parsing", () => {
  it("builds prefix + size + suffix, scaling down only when larger than the box", () => {
    expect(foursquarePhotoUrl(fsqPhoto("a", 1600, 1200), 1920)).toBe("https://fastly.4sqi.net/img/general/original/a.jpg");
    expect(foursquarePhotoUrl(fsqPhoto("a", 4000, 3000), 1920)).toBe("https://fastly.4sqi.net/img/general/1920x1440/a.jpg");
    expect(foursquarePhotoUrl(fsqPhoto("a", 1600, 1200), 480)).toBe("https://fastly.4sqi.net/img/general/480x360/a.jpg");
    expect(foursquarePhotoUrl({ ...fsqPhoto("a"), prefix: "https://evil.example.com/img/" }, 480)).toBeNull();
    expect(foursquarePhotoUrl({ suffix: "/a.jpg" }, 480)).toBeNull();
  });

  it("puts landscape photos first, skips tiny ones and credits Foursquare", () => {
    const list = parseFoursquarePhotos([fsqPhoto("portrait", 900, 1600), fsqPhoto("tiny", 200, 150), fsqPhoto("wide", 1600, 900)], "Galata Tower");
    expect(list.map((c) => c.url)).toEqual(["https://fastly.4sqi.net/img/general/original/wide.jpg", "https://fastly.4sqi.net/img/general/original/portrait.jpg"]);
    expect(list[0]).toMatchObject({ title: "Galata Tower", attribution: "Photo via Foursquare", thumb: "https://fastly.4sqi.net/img/general/480x270/wide.jpg" });
  });
});

describe("loose title match", () => {
  it("matches the place's article but not its neighbours", () => {
    expect(looselyMatches("Galata Tower", "Galata Tower")).toBe(true);
    expect(looselyMatches("Galata Kulesi Tower", "Galata Tower")).toBe(true);
    expect(looselyMatches("Hagia Sophia", "Hagia Sophia Grand Mosque")).toBe(true);
    expect(looselyMatches("Café de Flore", "Cafe de Flore")).toBe(true);
    expect(looselyMatches("Galata Tower", "Istanbul Modern")).toBe(false);
    expect(looselyMatches("The Louvre", "Tower of London")).toBe(false);
  });
});

// ------------------------------------------------------------------ API calls

describe("Unsplash search", () => {
  it("sends the key and version headers and asks for landscape photos", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "uk");
    const calls = fakeFetch([unsplashOk]);
    const list = await unsplashSearch("Japan", 5);
    expect(list).toHaveLength(2);
    expect(calls[0].url.searchParams.get("orientation")).toBe("landscape");
    expect(calls[0].url.searchParams.get("per_page")).toBe("5");
    expect(calls[0].headers).toMatchObject({ Authorization: "Client-ID uk", "Accept-Version": "v1" });
  });

  it("caches hits but not misses, and treats 403/429 as a miss", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "uk");
    const calls = fakeFetch([unsplashOk]);
    await unsplashSearch("Japan");
    await unsplashSearch("Japan");
    expect(calls).toHaveLength(1);

    for (const status of [403, 429]) {
      clearCoverCaches();
      const limited = fakeFetch([{ match: is("api.unsplash.com"), reply: () => json({ errors: ["Rate Limit Exceeded"] }, status) }]);
      expect(await unsplashSearch("Japan")).toEqual([]);
      expect(await unsplashSearch("Japan")).toEqual([]);
      expect(limited).toHaveLength(2);
    }
  });

  it("tracks a download only with a key and only to the Unsplash API", async () => {
    const calls = fakeFetch([{ match: is("api.unsplash.com"), reply: () => json({ url: "x" }) }]);
    await trackUnsplashDownload("https://api.unsplash.com/photos/u1/download");
    expect(calls).toHaveLength(0);
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "uk");
    await trackUnsplashDownload("https://evil.example.com/photos/u1/download");
    await trackUnsplashDownload("https://api.unsplash.com/photos/u1/download?ixid=x");
    expect(calls).toHaveLength(1);
    expect(calls[0].headers).toMatchObject({ Authorization: "Client-ID uk" });
  });
});

describe("Foursquare lookup", () => {
  it("searches near the coordinates with the service key, then reads the popular photos", async () => {
    vi.stubEnv("FOURSQUARE_API_KEY", "fk");
    const calls = fakeFetch([fsqSearchOk, fsqPhotosOk]);
    const list = await foursquarePhotos(place.place!);
    expect(list).toHaveLength(2);
    const [search, photos] = calls;
    expect(search.url.searchParams.get("query")).toBe("Galata Tower");
    expect(search.url.searchParams.get("ll")).toBe("41.0256,28.9744");
    expect(search.url.searchParams.get("radius")).toBe("300");
    expect(search.headers).toMatchObject({ Authorization: "Bearer fk", "X-Places-Api-Version": "2025-06-17" });
    expect(photos.url.searchParams.get("sort")).toBe("POPULAR");
    expect(photos.url.searchParams.get("limit")).toBe("50");
  });

  it("searches by name near the city when the place has no coordinates", async () => {
    vi.stubEnv("FOURSQUARE_API_KEY", "fk");
    const calls = fakeFetch([fsqSearchOk, fsqPhotosOk]);
    await foursquarePhotos({ name: "Galata Tower", city: "Istanbul", lat: null, lng: null });
    expect(calls[0].url.searchParams.get("near")).toBe("Istanbul");
    expect(calls[0].url.searchParams.has("ll")).toBe(false);
  });

  it("returns nothing on errors or without any result", async () => {
    vi.stubEnv("FOURSQUARE_API_KEY", "fk");
    fakeFetch([{ match: is("places-api.foursquare.com"), reply: () => json({ message: "nope" }, 401) }]);
    expect(await foursquarePhotos(place.place!)).toEqual([]);
    fakeFetch([{ match: is("places-api.foursquare.com", "/places/search"), reply: () => json({ results: [] }) }]);
    expect(await foursquarePhotos(place.place!)).toEqual([]);
  });
});

// ------------------------------------------------------------------ order

describe("missing keys", () => {
  it("with no keys, a country uses only the Wikipedia lookup, as before", async () => {
    const calls = fakeFetch([wikiSummaryOk]);
    const hit = await findCover(country);
    expect(hit?.url).toContain("upload.wikimedia.org");
    expect(hit?.title).toBe("Tourism in Japan");
    expect(new Set(hostsOf(calls))).toEqual(new Set(["en.wikipedia.org"]));
  });

  it("with no keys, a place uses only the Wikipedia name search, as before (no geosearch)", async () => {
    const calls = fakeFetch([wikiSummaryOk, wikiGeoOk, commonsGeoOk]);
    const hit = await findCover(place);
    expect(hit?.title).toBe("Galata Tower, Istanbul");
    expect(calls.every((c) => c.url.searchParams.get("list") !== "geosearch" && c.url.hostname === "en.wikipedia.org")).toBe(true);
  });

  it("with no keys, the picker shows up to 8 Commons search results, as before", async () => {
    const calls = fakeFetch([commonsSearchOk]);
    const list = await pickerCandidates(place);
    expect(list.map((c) => c.title)).toEqual(["Search1.jpg", "Search2.jpg", "Search3.jpg"]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url.searchParams.get("gsrsearch")).toBe("Galata Tower filetype:bitmap");
  });

  it("skips Unsplash silently when only the Foursquare key is set", async () => {
    vi.stubEnv("FOURSQUARE_API_KEY", "fk");
    const calls = fakeFetch([wikiSummaryOk, unsplashOk]);
    const hit = await findCover(city);
    expect(hit?.url).toContain("upload.wikimedia.org");
    expect(hostsOf(calls)).not.toContain("api.unsplash.com");
  });

  it("skips Foursquare silently when only the Unsplash key is set", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "uk");
    const calls = fakeFetch([wikiGeoOk, wikiSummaryOk, fsqSearchOk, fsqPhotosOk]);
    const hit = await findCover(place);
    expect(hostsOf(calls)).not.toContain("places-api.foursquare.com");
    expect(hit?.title).toBe("Galata Tower");
    expect(hit?.attribution).toContain("Wikipedia");
  });
});

describe("source order", () => {
  beforeEach(() => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "uk");
    vi.stubEnv("FOURSQUARE_API_KEY", "fk");
  });

  it("country and city: Unsplash first", async () => {
    const calls = fakeFetch([unsplashOk, wikiSummaryOk]);
    expect((await findCover(country))?.attribution).toMatch(/^Photo by Jane Doe on Unsplash/);
    expect(calls[0].url.searchParams.get("query")).toBe("Japan");
    expect(hostsOf(calls)).toEqual(["api.unsplash.com"]);
    const cityCalls = fakeFetch([unsplashOk, wikiSummaryOk]);
    await findCover(city);
    expect(cityCalls[0].url.searchParams.get("query")).toBe("Kyoto, Japan");
  });

  it("country: Wikipedia when Unsplash has nothing or is rate-limited", async () => {
    fakeFetch([{ match: is("api.unsplash.com"), reply: () => json({}, 429) }, wikiSummaryOk]);
    expect((await findCover(country))?.attribution).toContain("Wikipedia");
  });

  it("place: Foursquare first", async () => {
    const calls = fakeFetch([fsqSearchOk, fsqPhotosOk, wikiGeoOk, wikiSummaryOk, unsplashOk]);
    const hit = await findCover(place);
    expect(hit?.attribution).toBe("Photo via Foursquare");
    expect(new Set(hostsOf(calls))).toEqual(new Set(["places-api.foursquare.com"]));
  });

  it("place: then a nearby Wikipedia article that matches the name", async () => {
    const calls = fakeFetch([wikiGeoOk, wikiSummaryOk, commonsGeoOk, unsplashOk]);
    const hit = await findCover(place);
    expect(hit?.title).toBe("Galata Tower");
    const summaries = calls.filter((c) => c.url.pathname.startsWith("/api/rest_v1/page/summary/"));
    expect(summaries.map((c) => c.url.pathname)).toEqual(["/api/rest_v1/page/summary/Galata_Tower"]);
    expect(calls.find((c) => c.url.searchParams.get("list") === "geosearch")?.url.searchParams.get("gsradius")).toBe("500");
  });

  it("place: then Commons photos nearby", async () => {
    fakeFetch([{ match: (u) => u.searchParams.get("list") === "geosearch", reply: () => json({ query: { geosearch: [{ title: "Istanbul Modern" }] } }) }, commonsGeoOk, wikiSummaryOk, unsplashOk]);
    const hit = await findCover(place);
    expect(hit?.title).toBe("Near1.jpg");
  });

  it("place: then the Wikipedia name search, then Unsplash", async () => {
    const noGeo: Route = { match: (u) => u.searchParams.has("list") && u.searchParams.get("list") === "geosearch", reply: () => json({ query: { geosearch: [] } }) };
    const noCommons: Route = { match: is("commons.wikimedia.org"), reply: () => json({}) };
    fakeFetch([noGeo, noCommons, wikiSummaryOk, unsplashOk]);
    expect((await findCover(place))?.title).toBe("Galata Tower, Istanbul");

    clearCoverCaches();
    const noWiki: Route = { match: is("en.wikipedia.org"), reply: () => json({ type: "disambiguation" }) };
    const calls = fakeFetch([noGeo, noCommons, noWiki, unsplashOk]);
    const hit = await findCover(place);
    expect(hit?.attribution).toMatch(/Unsplash/);
    expect(calls.at(-1)?.url.searchParams.get("query")).toBe("Galata Tower Istanbul");
  });

  it("picker for a place: Foursquare, nearby Wikipedia, nearby Commons, then more — at most 12, no duplicates", async () => {
    const manyFsq: Route = { match: is("places-api.foursquare.com", "/places/fsq1/photos"), reply: () => json(Array.from({ length: 9 }, (_, i) => fsqPhoto(`p${i}`))) };
    fakeFetch([fsqSearchOk, manyFsq, wikiGeoOk, wikiSummaryOk, commonsGeoOk, commonsSearchOk, unsplashOk]);
    const list = await pickerCandidates(place);
    expect(list).toHaveLength(12);
    expect(new Set(list.map((c) => c.url)).size).toBe(12);
    expect(list.slice(0, 6).every((c) => c.attribution === "Photo via Foursquare")).toBe(true);
    expect(list[6].title).toBe("Galata Tower");
    expect(list.slice(7, 9).map((c) => c.title)).toEqual(["Near1.jpg", "Near2.jpg"]);
    expect(list[9].title).toBe("Galata Tower, Istanbul");
  });

  it("picker for a country: Unsplash first, then Commons", async () => {
    fakeFetch([unsplashOk, commonsSearchOk]);
    const list = await pickerCandidates(country);
    expect(list.map((c) => c.title)).toEqual(["view u1", "view u2", "Search1.jpg", "Search2.jpg", "Search3.jpg"]);
  });

  it("picker with a typed search uses it for Unsplash and Commons, not the place's own photos", async () => {
    const calls = fakeFetch([fsqSearchOk, fsqPhotosOk, unsplashOk, commonsSearchOk]);
    await pickerCandidates(place, "Bosphorus sunset");
    expect(hostsOf(calls)).not.toContain("places-api.foursquare.com");
    expect(calls[0].url.searchParams.get("query")).toBe("Bosphorus sunset");
  });
});
