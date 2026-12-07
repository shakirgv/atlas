// MapLibre GL 6 loads its web worker from a file next to its own module, which the bundler moves.
// This copies the worker to public/maplibre/ so the map can point at it (setWorkerUrl in components/map/maplibre.tsx).
// Runs on postinstall, so Vercel and local installs both get the copy that matches the installed version.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs");
const to = join(root, "public", "maplibre", "maplibre-gl-worker.mjs");
mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
console.log("maplibre worker copied to public/maplibre/");
