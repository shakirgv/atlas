import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { coordsFromUrl, guessCategory, isDuplicateOf, kmlFromKmz, MAX_IMPORT_ROWS, nearestCity, parseCsv, parseGeoJson, parseImportFile, parseKml } from "@/lib/google-import";

const SAVED_PLACES = JSON.stringify({
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [37.6208, 55.7539] }, properties: { Title: "Red Square", Comment: "Go at dawn", "Google Maps URL": "https://www.google.com/maps/place/Red+Square/@55.7539,37.6208,17z", Location: { Address: "Moscow, 109012", "Country Code": "RU" } } },
    { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { Title: "Café Pushkin", "Google Maps URL": "https://www.google.com/maps/place/Cafe+Pushkin/data=!4m2!3d55.7651!4d37.6049" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { Title: "Somewhere", "Google Maps URL": "https://www.google.com/maps/place/Somewhere/data=!4m2!3m1!1s0x1:0x2" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [1, 2] }, properties: {} },
  ],
});

const CSV = `Title,Note,URL,Tags,Comment\r\n"Hermitage Museum","Big, very big","https://www.google.com/maps/place/Hermitage/@59.9398,30.3146,17z",,\r\n"Quote ""Cafe""",,https://maps.app.goo.gl/abc,,\r\n,,,,\r\n`;

const KML = `<?xml version="1.0"?><kml><Document><Placemark><name>Gorky Park</name><description><![CDATA[Nice <b>park</b>]]></description><Point><coordinates>37.6016,55.7298,0</coordinates></Point></Placemark><Placemark><name>No point</name></Placemark></Document></kml>`;

describe("Google Maps URLs", () => {
  it("reads coordinates from the usual forms", () => {
    expect(coordsFromUrl("https://www.google.com/maps/place/X/@55.75,37.61,17z")).toEqual({ lat: 55.75, lng: 37.61 });
    expect(coordsFromUrl("https://www.google.com/maps/place/X/data=!4m2!3d55.7651!4d37.6049")).toEqual({ lat: 55.7651, lng: 37.6049 });
    expect(coordsFromUrl("https://maps.google.com/?q=48.8584,2.2945")).toEqual({ lat: 48.8584, lng: 2.2945 });
    expect(coordsFromUrl("https://www.google.com/maps/place/X/@-33.86,151.2,15z")).toEqual({ lat: -33.86, lng: 151.2 });
  });
  it("gives null when the link has none", () => {
    expect(coordsFromUrl("https://www.google.com/maps/place/X/data=!4m2!3m1!1s0x1:0x2")).toBeNull();
    expect(coordsFromUrl("https://maps.app.goo.gl/abc")).toBeNull();
    expect(coordsFromUrl(null)).toBeNull();
  });
});

describe("GeoJSON (Saved Places.json)", () => {
  const rows = parseGeoJson(SAVED_PLACES);
  it("reads titles, notes, addresses and pins", () => {
    expect(rows.map((r) => r.name)).toEqual(["Red Square", "Café Pushkin", "Somewhere"]);
    expect(rows[0]).toMatchObject({ lat: 55.7539, lng: 37.6208, note: "Go at dawn", address: "Moscow, 109012" });
  });
  it("treats 0,0 as missing and takes the pin from the link, else leaves it empty", () => {
    expect(rows[1]).toMatchObject({ lat: 55.7651, lng: 37.6049 });
    expect(rows[2]).toMatchObject({ lat: null, lng: null });
  });
});

describe("CSV (saved list)", () => {
  const rows = parseCsv(CSV);
  it("handles quotes, commas inside cells and blank rows", () => {
    expect(rows.map((r) => r.name)).toEqual(["Hermitage Museum", 'Quote "Cafe"']);
    expect(rows[0]!.note).toBe("Big, very big");
  });
  it("takes a pin from the link when it has one", () => {
    expect(rows[0]).toMatchObject({ lat: 59.9398, lng: 30.3146 });
    expect(rows[1]).toMatchObject({ lat: null, lng: null });
  });
  it("needs a Title column", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([]);
  });
});

describe("KML and KMZ", () => {
  it("reads placemarks with points", () => {
    const rows = parseKml(KML);
    expect(rows[0]).toMatchObject({ name: "Gorky Park", lat: 55.7298, lng: 37.6016, note: "Nice park" });
    expect(rows[1]).toMatchObject({ name: "No point", lat: null });
  });
  const zip = (name: string, content: string, deflate: boolean) => {
    const data = Buffer.from(content);
    const body = deflate ? deflateRawSync(data) : data;
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(0, 42);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    const cdOffset = local.length + nameBuf.length + body.length;
    eocd.writeUInt32LE(central.length + nameBuf.length, 12);
    eocd.writeUInt32LE(cdOffset, 16);
    const all = Buffer.concat([local, nameBuf, body, central, nameBuf, eocd]);
    return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
  };
  it("opens a stored and a deflated doc.kml", async () => {
    expect(await kmlFromKmz(zip("doc.kml", KML, false))).toBe(KML);
    expect(await kmlFromKmz(zip("doc.kml", KML, true))).toBe(KML);
  });
  it("rejects something that is not a zip", async () => {
    await expect(kmlFromKmz(new ArrayBuffer(40))).rejects.toThrow(/not a valid KMZ/);
  });
});

describe("parseImportFile", () => {
  const file = (name: string, text: string) => ({ name, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer });
  it("picks the parser from the name and the content", async () => {
    expect((await parseImportFile(file("Saved Places.json", SAVED_PLACES))).format).toBe("geojson");
    expect((await parseImportFile(file("list.csv", CSV))).format).toBe("csv");
    expect((await parseImportFile(file("map.kml", KML))).format).toBe("kml");
    expect((await parseImportFile(file("export", SAVED_PLACES))).rows).toHaveLength(3);
  });
  it("keeps the first 1000 rows and says so", async () => {
    const csv = "Title\n" + Array.from({ length: MAX_IMPORT_ROWS + 5 }, (_, i) => `Place ${i}`).join("\n");
    const res = await parseImportFile(file("big.csv", csv));
    expect(res.rows).toHaveLength(MAX_IMPORT_ROWS);
    expect(res.truncated).toBe(true);
  });
});

describe("guesses and checks", () => {
  it("guesses a category from the name", () => {
    expect(guessCategory("Hermitage Museum")).toBe("museum");
    expect(guessCategory("Coffee Room")).toBe("cafe");
    expect(guessCategory("Hotel Metropol")).toBe("stay");
    expect(guessCategory("St. Basil's Cathedral")).toBe("sight");
    expect(guessCategory("Joe's")).toBe("other");
  });
  it("finds the nearest trip city within range", () => {
    const cities = [{ id: "moscow", lat: 55.75, lng: 37.62 }, { id: "spb", lat: 59.93, lng: 30.33 }, { id: "nopin", lat: null, lng: null }];
    expect(nearestCity({ lat: 55.76, lng: 37.6 }, cities)?.id).toBe("moscow");
    expect(nearestCity({ lat: 35, lng: 139 }, cities)).toBeNull();
  });
  it("flags a row already saved in that city", () => {
    const existing = [{ city_id: "moscow", name: "Red Square", lat: 55.7539, lng: 37.6208 }];
    expect(isDuplicateOf({ name: "red  SQUARE", lat: null, lng: null }, "moscow", existing)).toBe(true);
    expect(isDuplicateOf({ name: "Kremlin", lat: 55.7541, lng: 37.6209 }, "moscow", existing)).toBe(true);
    expect(isDuplicateOf({ name: "Red Square", lat: null, lng: null }, "spb", existing)).toBe(false);
  });
});
