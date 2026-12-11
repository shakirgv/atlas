#!/usr/bin/env node
// npm run i18n:sync [-- --prune]
// Adds every key that is new in messages/en.json to each other locale as an empty string, in en.json's order.
// Lists keys that no longer exist in en.json; removes them only with --prune. Never changes a translation.
import { flatten, readMessages, SOURCE_LOCALE, targetLocales, unflatten, writeMessages } from "./lib.mjs";

const prune = process.argv.includes("--prune");
const source = flatten(readMessages(SOURCE_LOCALE));

for (const locale of targetLocales()) {
  const current = flatten(readMessages(locale));
  const next = new Map();
  let added = 0;
  for (const key of source.keys()) {
    if (current.has(key)) next.set(key, current.get(key));
    else {
      next.set(key, "");
      added++;
    }
  }
  const obsolete = [...current.keys()].filter((k) => !source.has(k));
  if (!prune) for (const k of obsolete) next.set(k, current.get(k));
  writeMessages(locale, unflatten(next));
  console.log(`${locale}: ${added} key(s) added${obsolete.length ? `, ${obsolete.length} obsolete key(s) ${prune ? "removed" : "kept (run with --prune to remove)"}` : ""}.`);
  if (obsolete.length && !prune) for (const k of obsolete.slice(0, 50)) console.log(`  obsolete: ${k}`);
}
