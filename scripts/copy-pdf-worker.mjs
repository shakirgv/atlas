// pdf.js parses PDFs in a web worker loaded from a URL. This copies the worker that matches the installed
// pdfjs-dist to public/pdfjs/, where lib/pdf-text.ts points it. Runs on postinstall, like the MapLibre worker.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs");
const to = join(root, "public", "pdfjs", "pdf.worker.min.mjs");
mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
console.log("pdf.js worker copied to public/pdfjs/");
