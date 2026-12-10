// Builds the open-data snapshots behind Stats → Collections, from Wikidata (CC0, https://www.wikidata.org):
//   data/unesco-sites.json  UNESCO World Heritage sites still inscribed:
//                           [wikidataId, name, countryCodes ("FR" or "FR|ES"), lat, lng, type (c|n|m), year, radiusKm]
//   data/capitals.json      Current capitals of sovereign states: [wikidataId, name, countryCode, lat, lng]
//   data/collections.meta.json  The snapshot date, the source and the license.
// The type comes from the World Heritage criteria (P2614): (i)–(vi) cultural, (vii)–(x) natural, both mixed.
// radiusKm is the radius of a circle of the site's area (P2046) when Wikidata gives one, else 0 (2 km is used).
// Usage: node scripts/gen-collections.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ENDPOINT = "https://query.wikidata.org/sparql";

async function sparql(query) {
  const res = await fetch(`${ENDPOINT}?${new URLSearchParams({ query })}`, {
    headers: { Accept: "application/sparql-results+json", "User-Agent": "AtlasDataSnapshot/1.0 (open-data snapshot script)" },
  });
  if (!res.ok) throw new Error(`Wikidata answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()).results.bindings;
}

const qid = (uri) => uri.slice(uri.lastIndexOf("/") + 1);
/** "Point(37.6175 55.7520)" → [lat, lng]. */
const point = (wkt) => {
  const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(wkt ?? "");
  return m ? [Number(m[2]), Number(m[1])] : null;
};
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

const CULTURAL = new Set(["Q23038972", "Q23038976", "Q23038977", "Q23038978", "Q23038979", "Q23038980"]);
const NATURAL = new Set(["Q23038981", "Q23038983", "Q23038985", "Q23038986"]);

async function unesco() {
  const rows = await sparql(`
    SELECT ?s ?label ?iso ?coord ?area ?start ?crit WHERE {
      ?s p:P1435 ?st . ?st ps:P1435 wd:Q9259 .
      FILTER NOT EXISTS { ?st pq:P582 ?end }
      ?s wdt:P757 ?whs . FILTER(REGEX(?whs, "^[0-9]+(bis|ter|quater)?$"))
      ?s rdfs:label ?label FILTER(LANG(?label) = "en")
      OPTIONAL { ?st pq:P580 ?start }
      OPTIONAL { ?s wdt:P625 ?coord }
      OPTIONAL { ?s wdt:P17 ?country . ?country wdt:P297 ?iso }
      OPTIONAL { ?s p:P2046/psn:P2046/wikibase:quantityAmount ?area }
      OPTIONAL { ?s wdt:P2614 ?crit }
    }`);
  const sites = new Map();
  for (const r of rows) {
    const id = qid(r.s.value);
    const s = sites.get(id) ?? { id, name: r.label.value, iso: new Set(), coord: null, area: 0, year: null, c: false, n: false };
    if (r.iso) s.iso.add(r.iso.value.toUpperCase());
    if (!s.coord && r.coord) s.coord = point(r.coord.value);
    if (r.area) s.area = Math.max(s.area, Number(r.area.value));
    if (r.start) {
      const y = Number(r.start.value.slice(0, 4));
      if (y > 1970 && (!s.year || y < s.year)) s.year = y;
    }
    if (r.crit) {
      const c = qid(r.crit.value);
      if (CULTURAL.has(c)) s.c = true;
      if (NATURAL.has(c)) s.n = true;
    }
    sites.set(id, s);
  }
  const out = [...sites.values()]
    .filter((s) => s.coord && s.iso.size)
    .map((s) => {
      // psn normalises area to square metres.
      const radiusKm = s.area > 0 ? round(Math.sqrt(s.area / 1e6 / Math.PI), 2) : 0;
      return [s.id, s.name, [...s.iso].sort().join("|"), round(s.coord[0], 5), round(s.coord[1], 5), s.c && s.n ? "m" : s.n ? "n" : "c", s.year ?? 0, radiusKm];
    })
    .sort((a, b) => a[1].localeCompare(b[1]));
  return out;
}

async function capitals() {
  const rows = await sparql(`
    SELECT ?cap ?label ?iso ?coord ?rank WHERE {
      ?country wdt:P31 wd:Q3624078 ; wdt:P297 ?iso .
      FILTER NOT EXISTS { ?country wdt:P576 ?dissolved }
      ?country p:P36 ?cs . ?cs ps:P36 ?cap ; wikibase:rank ?rank .
      FILTER(?rank != wikibase:DeprecatedRank)
      FILTER NOT EXISTS { ?cs pq:P582 ?end }
      ?cap wdt:P625 ?coord .
      ?cap rdfs:label ?label FILTER(LANG(?label) = "en")
    }`);
  // A country with a preferred capital keeps only that one; otherwise every current one (Bolivia, South Africa…).
  const byCountry = new Map();
  for (const r of rows) {
    const iso = r.iso.value.toUpperCase();
    const list = byCountry.get(iso) ?? [];
    const c = point(r.coord.value);
    if (!c || list.some((x) => x.id === qid(r.cap.value))) continue;
    list.push({ id: qid(r.cap.value), name: r.label.value, coord: c, preferred: r.rank.value.endsWith("PreferredRank") });
    byCountry.set(iso, list);
  }
  const out = [];
  for (const [iso, list] of byCountry) {
    const keep = list.some((x) => x.preferred) ? list.filter((x) => x.preferred) : list;
    for (const x of keep) out.push([x.id, x.name, iso, round(x.coord[0], 5), round(x.coord[1], 5)]);
  }
  return out.sort((a, b) => a[2].localeCompare(b[2]) || a[1].localeCompare(b[1]));
}

const [sites, caps] = [await unesco(), await capitals()];
writeFileSync(join(root, "data", "unesco-sites.json"), JSON.stringify(sites));
writeFileSync(join(root, "data", "capitals.json"), JSON.stringify(caps));
const meta = { snapshot: new Date().toISOString().slice(0, 10), source: "Wikidata (https://www.wikidata.org), SPARQL endpoint " + ENDPOINT, license: "CC0 1.0", sites: sites.length, capitals: caps.length };
writeFileSync(join(root, "data", "collections.meta.json"), JSON.stringify(meta, null, 2) + "\n");
console.log(`${sites.length} UNESCO sites and ${caps.length} capitals written (snapshot ${meta.snapshot})`);
