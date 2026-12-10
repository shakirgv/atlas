// Builds data/airlines.openflights.json from OpenFlights' airlines.dat (ODbL 1.0, https://openflights.org/data).
// Kept as its own file, not merged into any Atlas table, so the ODbL attribution stays with it.
// Keeps airlines that have a two-character IATA code, as rows: [iata, icao, name, country]. When a code is
// shared, the active airline wins, then the lower OpenFlights id.
// Usage: node scripts/gen-airlines.mjs <path to airlines.dat>
//   (download: https://raw.githubusercontent.com/jpatokal/openflights/master/data/airlines.dat)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = process.argv[2];
if (!source) throw new Error("Pass the path to OpenFlights' airlines.dat");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** One CSV line of airlines.dat: quoted strings, \N for null. */
function parseLine(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((v) => (v === "\\N" ? "" : v.trim()));
}

const best = new Map();
for (const line of readFileSync(source, "utf8").split(/\r?\n/)) {
  if (!line.trim()) continue;
  const [id, name, , iata, icao, , country, active] = parseLine(line);
  if (!/^[A-Z0-9]{2}$/.test(iata ?? "") || !name) continue;
  const row = { id: Number(id), active: active === "Y", data: [iata, /^[A-Z]{3}$/.test(icao ?? "") ? icao : "", name, country ?? ""] };
  const prev = best.get(iata);
  if (!prev || (row.active && !prev.active) || (row.active === prev.active && row.id < prev.id)) best.set(iata, row);
}
const rows = [...best.values()].map((r) => r.data).sort((a, b) => a[0].localeCompare(b[0]));
writeFileSync(join(root, "data", "airlines.openflights.json"), JSON.stringify(rows));
console.log(`${rows.length} airlines written to data/airlines.openflights.json`);
