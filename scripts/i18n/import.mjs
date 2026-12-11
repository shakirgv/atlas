#!/usr/bin/env node
// npm run i18n:import [-- --locale az] [-- --file path.json] [-- --overwrite] [-- --dry-run]
// Brings translations from POEditor into messages/<locale>.json (every locale but English, or --locale).
// A value already written in the file is never replaced unless --overwrite is given: such differences are
// listed instead. Empty values from POEditor and keys that en.json doesn't have are ignored.
//   --file path.json   read a file exported from POEditor (Key-Value JSON) instead of calling the API; needs --locale
//   --dry-run          only reports what would change
import fs from "node:fs";
import { flatten, poeditor, poeditorConfig, poeditorLanguage, readMessages, SOURCE_LOCALE, targetLocales, unflatten, writeMessages } from "./lib.mjs";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const dry = args.includes("--dry-run");
const overwrite = args.includes("--overwrite");
const only = opt("--locale");
const file = opt("--file");
const locales = targetLocales();

if (only && !locales.includes(only)) {
  console.error(`Unknown locale "${only}". Locales: ${locales.join(", ")}.`);
  process.exit(2);
}
if (file && !only) {
  console.error("--file needs --locale (which language the file is).");
  process.exit(2);
}

async function remote(locale) {
  if (file) return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const { token, id } = poeditorConfig();
  const { url } = await poeditor("projects/export", { api_token: token, id, language: poeditorLanguage(locale), type: "key_value_json" });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download for ${locale} failed: ${res.status}`);
  return res.json();
}

const source = flatten(readMessages(SOURCE_LOCALE));
for (const locale of only ? [only] : locales) {
  const theirs = flatten(await remote(locale));
  const mine = flatten(readMessages(locale));
  const next = new Map();
  let filled = 0;
  let replaced = 0;
  const kept = [];
  for (const key of source.keys()) {
    const current = mine.get(key) ?? "";
    const incoming = (theirs.get(key) ?? "").trim() ? theirs.get(key) : "";
    if (!incoming || incoming === current) next.set(key, current);
    else if (!current.trim()) {
      next.set(key, incoming);
      filled++;
    } else if (overwrite) {
      next.set(key, incoming);
      replaced++;
    } else {
      next.set(key, current);
      kept.push(key);
    }
  }
  // Keys en.json no longer has stay as they were (npm run i18n:sync -- --prune removes them).
  for (const [k, v] of mine) if (!source.has(k)) next.set(k, v);
  if (!dry) writeMessages(locale, unflatten(next));
  console.log(`${locale}: ${filled} filled${overwrite ? `, ${replaced} replaced` : ""}${kept.length ? `, ${kept.length} kept (the file's own text differs; --overwrite takes POEditor's)` : ""}${dry ? " (dry run, nothing written)" : ""}.`);
  for (const k of kept.slice(0, 20)) console.log(`  kept: ${k}`);
  if (kept.length > 20) console.log(`  … ${kept.length - 20} more`);
}
