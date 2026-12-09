// Builds data/airports.json from the mwgg/Airports dataset (MIT, https://github.com/mwgg/Airports).
// Keeps only airports that have an IATA code, as compact rows: [iata, name, city, country, lat, lng, tz].
// Usage: node scripts/gen-airports.mjs <path to mwgg airports.json>
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = process.argv[2];
if (!source) throw new Error("Pass the path to mwgg's airports.json");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const raw = JSON.parse(readFileSync(source, "utf8"));
const round = (n) => Math.round(n * 1000) / 1000;
const rows = Object.values(raw)
  .filter((a) => /^[A-Z]{3}$/.test(a.iata ?? "") && a.tz && Number.isFinite(a.lat) && Number.isFinite(a.lon))
  .map((a) => [a.iata, a.name.trim(), (a.city ?? "").trim(), a.country, round(a.lat), round(a.lon), a.tz])
  .sort((a, b) => a[0].localeCompare(b[0]));
// One code, one airport: the dataset has a few duplicates; keep the first.
const seen = new Set();
const unique = rows.filter((r) => (seen.has(r[0]) ? false : (seen.add(r[0]), true)));
writeFileSync(join(root, "data", "airports.json"), JSON.stringify(unique));
console.log(`${unique.length} airports written to data/airports.json`);
