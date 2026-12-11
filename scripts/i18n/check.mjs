#!/usr/bin/env node
// npm run i18n:check [-- --verbose]
// Reports, per locale: keys missing from the file, keys still empty (not translated yet), obsolete keys, and
// translations whose {placeholders} differ from English. For messages/en.json itself: empty values, broken
// ICU syntax, and message keys used in the code that en.json doesn't have.
// Exit code 1 only for problems in English or the code (they break the app). Untranslated text never fails.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { flatten, messagesPath, readMessages, rel, ROOT, SOURCE_LOCALE, targetLocales } from "./lib.mjs";

const require = createRequire(import.meta.url);
const { parse, TYPE } = require("@formatjs/icu-messageformat-parser");
const verbose = process.argv.includes("--verbose");
const LIMIT = verbose ? Infinity : 15;

const source = flatten(readMessages(SOURCE_LOCALE));
let failed = false;

function list(title, items) {
  if (!items.length) return;
  console.log(`  ${title}: ${items.length}`);
  for (const item of items.slice(0, LIMIT)) console.log(`    ${item}`);
  if (items.length > LIMIT) console.log(`    … ${items.length - LIMIT} more (--verbose shows all)`);
}

/** The argument names a message uses ({name}, {count, plural, …}, <tag>), or null when it doesn't parse. */
function argsOf(message) {
  try {
    const names = new Set();
    const walk = (nodes) => {
      for (const n of nodes) {
        if (n.type === TYPE.argument || n.type === TYPE.number || n.type === TYPE.date || n.type === TYPE.time) names.add(n.value);
        if (n.type === TYPE.plural || n.type === TYPE.select) {
          names.add(n.value);
          for (const o of Object.values(n.options)) walk(o.value);
        }
        if (n.type === TYPE.tag) {
          names.add(`<${n.value}>`);
          walk(n.children);
        }
      }
    };
    walk(parse(message));
    return names;
  } catch {
    return null;
  }
}

// --- English ---------------------------------------------------------------------------------------------
console.log(`${SOURCE_LOCALE} (${rel(messagesPath(SOURCE_LOCALE))}): ${source.size} keys`);
const enEmpty = [...source].filter(([, v]) => !v.trim()).map(([k]) => k);
const enBroken = [...source].filter(([, v]) => argsOf(v) === null).map(([k]) => k);
list("empty in English", enEmpty);
list("ICU syntax errors", enBroken);

// --- Keys used in the code -------------------------------------------------------------------------------
// t("key"), tx.rich("key"), tr("key"), t.has("key")… with the namespace of the useTranslations / getTranslations
// call that made each translator. Keys built at run time (template strings, variables) can't be checked here.
const CODE_DIRS = ["app", "components", "lib", "actions", "i18n"];
const files = [];
const walkDir = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkDir(p);
    else if (/\.(tsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name)) files.push(p);
  }
};
for (const d of CODE_DIRS) if (fs.existsSync(path.join(ROOT, d))) walkDir(path.join(ROOT, d));

const objectKeys = new Set();
for (const key of source.keys()) {
  const parts = key.split(".");
  for (let i = 1; i < parts.length; i++) objectKeys.add(parts.slice(0, i).join("."));
}

const missingInEn = new Map();
let usedCount = 0;
// For keys whose translator isn't a plain declaration (destructured from Promise.all…): accepted when some
// namespace has them, since the namespace can't be read here.
const suffixes = new Set();
for (const key of source.keys()) {
  const parts = key.split(".");
  for (let i = 1; i < parts.length; i++) suffixes.add(parts.slice(i).join("."));
}
const DECL = /(?:const|let)\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations|getTranslatorFor)\(\s*(?:"([^"]*)"|\{[^}]*?namespace:\s*"([^"]*)"[^}]*\})?/g;
for (const file of files) {
  const code = fs.readFileSync(file, "utf8");
  // Every declaration with its position: a call uses the nearest one above it (functions in one file often
  // each make their own `t` with a different namespace).
  const decls = [...code.matchAll(DECL)].map((m) => ({ name: m[1], ns: m[2] ?? m[3] ?? "", at: m.index }));
  // const [sp, t] = await Promise.all([searchParams, getTranslations("auth")])
  for (const m of code.matchAll(/\[([\w\s,]+)\]\s*=\s*await\s+Promise\.all\(\[([^\]]*)\]\)/g)) {
    const vars = m[1].split(",").map((v) => v.trim());
    m[2].split(",").forEach((item, i) => {
      const t = /(?:useTranslations|getTranslations)\(\s*(?:"([^"]*)")?\s*\)/.exec(item);
      if (t && vars[i]) decls.push({ name: vars[i], ns: t[1] ?? "", at: m.index });
    });
  }
  decls.sort((a, b) => a.at - b.at);
  const names = new Set(["tr", ...decls.map((d) => d.name)]);
  for (const name of names) {
    const call = new RegExp(`(?<![\\w.])${name}(?:\\.(?:rich|markup|raw|has))?\\(\\s*"([A-Za-z0-9_.-]+)"`, "g");
    for (const m of code.matchAll(call)) {
      const decl = decls.filter((d) => d.name === name && d.at < m.index).at(-1);
      const ns = name === "tr" && !decl ? "" : (decl?.ns ?? null);
      const key = ns ? `${ns}.${m[1]}` : m[1];
      usedCount++;
      if (source.has(key) || objectKeys.has(key)) continue;
      if (ns === null && suffixes.has(m[1])) continue;
      if (!missingInEn.has(key)) missingInEn.set(key, rel(file));
    }
  }
}
console.log(`  keys used in the code: ${usedCount} calls checked`);
list("used in the code but missing from en.json", [...missingInEn].map(([k, f]) => `${k}  (${f})`));
if (enEmpty.length || enBroken.length || missingInEn.size) failed = true;

// --- Other locales ---------------------------------------------------------------------------------------
for (const locale of targetLocales()) {
  const file = messagesPath(locale);
  const current = flatten(readMessages(locale));
  const missing = [...source.keys()].filter((k) => !current.has(k));
  const empty = [...source.keys()].filter((k) => current.has(k) && !current.get(k).trim());
  const obsolete = [...current.keys()].filter((k) => !source.has(k));
  const mismatched = [];
  const broken = [];
  for (const [k, v] of current) {
    if (!source.has(k) || !v.trim()) continue;
    const mine = argsOf(v);
    if (mine === null) {
      broken.push(k);
      continue;
    }
    const en = argsOf(source.get(k));
    if (!en) continue;
    const lost = [...en].filter((a) => !mine.has(a));
    const extra = [...mine].filter((a) => !en.has(a));
    if (lost.length || extra.length) mismatched.push(`${k}: ${[...lost.map((a) => `missing ${a}`), ...extra.map((a) => `unknown ${a}`)].join(", ")}`);
  }
  const done = source.size - missing.length - empty.length;
  const pct = source.size ? Math.floor((done / source.size) * 100) : 100;
  console.log(`\n${locale} (${fs.existsSync(file) ? rel(file) : "no file yet"}): ${done}/${source.size} translated (${pct}%)`);
  list("missing from the file (run npm run i18n:sync)", missing);
  if (empty.length) console.log(`  not translated yet: ${empty.length}`);
  list("obsolete (npm run i18n:sync -- --prune removes them)", obsolete);
  list("placeholders differ from English", mismatched);
  list("ICU syntax errors", broken);
}

console.log(failed ? "\nProblems in English or the code: fix them before shipping." : "\nEnglish and the code are consistent. Untranslated text falls back to English.");
process.exit(failed ? 1 : 0);
