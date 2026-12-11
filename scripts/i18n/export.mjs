#!/usr/bin/env node
// npm run i18n:export [-- --dry-run] [-- --sync-terms] [-- --with-translations]
// Sends messages/en.json to POEditor: every key becomes a term (its key is the term name) and the English text
// its English translation. Keys are sent flat ("settings.language.title"), so nothing depends on nesting.
//   --sync-terms          also deletes POEditor terms that are no longer in en.json (default: keep them)
//   --with-translations   also sends the other locales' non-empty values, but never overwrites a translation
//                         that POEditor already has
//   --dry-run             only prints what would be sent
import { flatten, poeditor, poeditorConfig, poeditorLanguage, readMessages, SOURCE_LOCALE, sleep, targetLocales } from "./lib.mjs";

const dry = process.argv.includes("--dry-run");
const syncTerms = process.argv.includes("--sync-terms");
const withTranslations = process.argv.includes("--with-translations");

const asFile = (flat) => new Blob([JSON.stringify(Object.fromEntries(flat), null, 2)], { type: "application/json" });

const source = flatten(readMessages(SOURCE_LOCALE));
const uploads = [{ locale: SOURCE_LOCALE, flat: source, overwrite: "1" }];
if (withTranslations) {
  for (const locale of targetLocales()) {
    const filled = new Map([...flatten(readMessages(locale))].filter(([k, v]) => source.has(k) && v.trim()));
    if (filled.size) uploads.push({ locale, flat: filled, overwrite: "0" });
  }
}

if (dry) {
  for (const u of uploads) console.log(`${u.locale}: ${u.flat.size} value(s)${u.locale === SOURCE_LOCALE ? ` as terms${syncTerms ? " (terms not in en.json would be deleted)" : ""}` : " (only where POEditor has none)"}`);
  process.exit(0);
}

const { token, id } = poeditorConfig();
for (const [i, u] of uploads.entries()) {
  // POEditor accepts one upload every 20 seconds.
  if (i > 0) await sleep(21_000);
  const isSource = u.locale === SOURCE_LOCALE;
  const result = await poeditor("projects/upload", {
    api_token: token,
    id,
    updating: isSource ? "terms_translations" : "translations",
    language: poeditorLanguage(u.locale),
    overwrite: u.overwrite,
    sync_terms: isSource && syncTerms ? "1" : "0",
    file: asFile(u.flat),
  });
  const t = result.terms ?? {};
  const tr = result.translations ?? {};
  console.log(`${u.locale}: terms +${t.added ?? 0} −${t.deleted ?? 0}; translations +${tr.added ?? 0} ~${tr.updated ?? 0}`);
}
