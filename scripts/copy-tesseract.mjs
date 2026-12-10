// MRZ reading runs tesseract.js in the browser, fully offline: its worker and WebAssembly cores are served from
// public/tesseract/ instead of a CDN, and the MRZ model from public/tesseract-lang/ (committed, BSD-3-Clause).
// This copies the worker and the LSTM cores that match the installed packages. Runs on postinstall.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Versioned, so the service worker's cache-first copy is replaced when tesseract.js is upgraded.
const { version } = JSON.parse(readFileSync(join(root, "node_modules", "tesseract.js", "package.json"), "utf8"));
rmSync(join(root, "public", "tesseract"), { recursive: true, force: true });
const out = join(root, "public", "tesseract", version);
mkdirSync(out, { recursive: true });
copyFileSync(join(root, "node_modules", "tesseract.js", "dist", "worker.min.js"), join(out, "worker.min.js"));
const core = join(root, "node_modules", "tesseract.js-core");
for (const name of readdirSync(core).filter((n) => /^tesseract-core.*-lstm\.(wasm|js|wasm\.js)$/.test(n))) copyFileSync(join(core, name), join(out, name));
console.log(`tesseract.js worker and cores copied to public/tesseract/${version}/`);
