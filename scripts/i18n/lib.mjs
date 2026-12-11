// Shared helpers for the i18n scripts (sync, check, export, import). Plain Node, no build step.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const MESSAGES_DIR = path.join(ROOT, "messages");
export const SOURCE_LOCALE = "en";

/** The locales from i18n/config.ts (the one list), without the source locale. */
export function targetLocales() {
  const src = fs.readFileSync(path.join(ROOT, "i18n/config.ts"), "utf8");
  const m = /export const LOCALES = \[([^\]]*)\]/.exec(src);
  if (!m) throw new Error("LOCALES not found in i18n/config.ts");
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).filter((l) => l !== SOURCE_LOCALE);
}

export function messagesPath(locale) {
  return path.join(MESSAGES_DIR, `${locale}.json`);
}

/** A messages file as a tree; a missing or empty file is {}. A broken file stops the script. */
export function readMessages(locale) {
  const file = messagesPath(locale);
  if (!fs.existsSync(file)) return {};
  const raw = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch (e) {
    throw new Error(`${path.relative(ROOT, file)} is not valid JSON: ${e.message}`);
  }
}

export function writeMessages(locale, tree) {
  fs.writeFileSync(messagesPath(locale), JSON.stringify(tree, null, 2) + "\n", "utf8");
}

/** { "a.b": "text" } in the source order. */
export function flatten(tree, prefix = "", out = new Map()) {
  for (const [k, v] of Object.entries(tree ?? {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") flatten(v, key, out);
    else out.set(key, typeof v === "string" ? v : String(v ?? ""));
  }
  return out;
}

export function unflatten(flat) {
  const out = {};
  for (const [key, value] of flat) {
    const parts = key.split(".");
    let cur = out;
    for (const p of parts.slice(0, -1)) cur = cur[p] && typeof cur[p] === "object" ? cur[p] : (cur[p] = {});
    cur[parts.at(-1)] = value;
  }
  return out;
}

export function rel(file) {
  return path.relative(ROOT, file).replaceAll("\\", "/");
}

// --- POEditor ------------------------------------------------------------------------------------------------
// The API token and project id come from the environment (POEDITOR_API_TOKEN, POEDITOR_PROJECT_ID), e.g. in
// .env.local, which the npm scripts load. They are never written to any file by these scripts.
export function poeditorConfig() {
  const token = process.env.POEDITOR_API_TOKEN;
  const id = process.env.POEDITOR_PROJECT_ID;
  if (!token || !id) {
    console.error("Set POEDITOR_API_TOKEN and POEDITOR_PROJECT_ID (in .env.local or the shell). POEditor: Account settings → API access.");
    process.exit(2);
  }
  return { token, id };
}

/** One POEditor API v2 call (form-encoded or multipart); throws with POEditor's own message on failure. */
export async function poeditor(endpoint, fields) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) body.append(k, v);
  const res = await fetch(`https://api.poeditor.com/v2/${endpoint}`, { method: "POST", body });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.response?.status !== "success") throw new Error(`POEditor ${endpoint}: ${json?.response?.message ?? res.status}`);
  return json.result ?? {};
}

/** POEditor's language code for a locale (they match for en, az, ru, tr). */
export const poeditorLanguage = (locale) => locale;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
