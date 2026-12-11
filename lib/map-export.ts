import { tr } from "@/lib/i18n";
import { COUNTRIES } from "@/lib/countries";
import { STATUS_PALETTE } from "@/lib/status-palette";

/** Sizes at 1x. The A3 poster keeps the ISO ratio (1 : √2). */
export const EXPORT_ASPECTS = {
  "1:1": { get label() { return tr("map.export.sizes.square"); }, width: 1080, height: 1080 },
  "4:5": { get label() { return tr("map.export.sizes.portrait"); }, width: 1080, height: 1350 },
  "9:16": { get label() { return tr("map.export.sizes.story"); }, width: 1080, height: 1920 },
  "16:9": { get label() { return tr("map.export.sizes.wide"); }, width: 1920, height: 1080 },
  a3: { get label() { return tr("map.export.sizes.a3"); }, width: 1754, height: 2480 },
} as const;
export type ExportAspect = keyof typeof EXPORT_ASPECTS;

export type ExportTheme = "light" | "dark" | "transparent";

/** Longest side of an exported image: bigger canvases fail on phones. */
export const MAX_EXPORT_SIDE = 4096;

/** Pixel size for an aspect and scale. Past the cap it shrinks evenly, so the image is never cropped. */
export function exportSize(aspect: ExportAspect, scale: number) {
  const base = EXPORT_ASPECTS[aspect];
  const fit = Math.min(scale, MAX_EXPORT_SIDE / Math.max(base.width, base.height));
  return { width: Math.round(base.width * fit), height: Math.round(base.height * fit) };
}

/**
 * The "of the world" denominator: 195 UN-recognised countries, the same as the Stats page
 * (`WORLD_COUNTRY_COUNT`). That is the 193 members plus the observers Vatican City and Palestine;
 * `world-countries` already marks the Vatican as a member, so only Palestine is added. Territories such
 * as Hong Kong show on the map but don't count, on either side of the fraction.
 */
export const UN_RECOGNISED_CODES: ReadonlySet<string> = new Set(COUNTRIES.filter((c) => c.unMember || c.cca2 === "PS").map((c) => c.cca2));

/** Percent of the world visited, unrounded. */
export function worldShare(visitedCodes: Iterable<string>) {
  let n = 0;
  for (const code of new Set(visitedCodes)) if (UN_RECOGNISED_CODES.has(code)) n++;
  return (n / UN_RECOGNISED_CODES.size) * 100;
}

export function worldPercent(visitedCodes: Iterable<string>) {
  return Math.round(worldShare(visitedCodes));
}

/** "23 countries · 12% of the world · 58 cities"; only visited countries count toward the percentage. */
export function exportStats(countries: { code: string; status: string }[], cityCount: number) {
  const unique = new Map<string, string>();
  for (const c of countries) if (unique.get(c.code) !== "visited") unique.set(c.code, c.status);
  const visited = [...unique].filter(([, status]) => status === "visited").map(([code]) => code);
  const cities = cityCount ? [tr("units.cities", { count: cityCount })] : [];
  if (visited.length) return [tr("units.countries", { count: visited.length }), `${worldPercent(visited)}% of the world`, ...cities];
  if (unique.size) return [`${tr("units.countries", { count: unique.size })} planned`, ...cities];
  return cities;
}

/** What the map draws; Stats and Legend are details of the image, and presets leave them alone. */
export type ExportLayers = { visited: boolean; planned: boolean; wishlist: boolean; route: boolean; cities: boolean; transport: boolean };
export type ExportPreset = "clean" | "detailed";

export const EXPORT_PRESETS: Record<ExportPreset, { label: string; hint: string; layers: ExportLayers }> = {
  clean: { get label() { return tr("map.export.presets.clean"); }, get hint() { return tr("map.export.presets.cleanHint"); }, layers: { visited: true, planned: true, wishlist: true, route: true, cities: false, transport: false } },
  detailed: { get label() { return tr("map.export.presets.detailed"); }, get hint() { return tr("map.export.presets.detailedHint"); }, layers: { visited: true, planned: true, wishlist: true, route: true, cities: true, transport: true } },
};

/** The preset these layers match, or null once they've been changed by hand. */
export function exportPresetFor(layers: ExportLayers): ExportPreset | null {
  const keys = Object.keys(EXPORT_PRESETS.clean.layers) as (keyof ExportLayers)[];
  return (Object.keys(EXPORT_PRESETS) as ExportPreset[]).find((p) => keys.every((k) => EXPORT_PRESETS[p].layers[k] === layers[k])) ?? null;
}

export type ExportPalette = { bg: string | null; ocean: string; land: string; landStroke: string; ink: string; muted: string; accent: string; visited: string; planned: string; wishlist: string; dream: string; surface: string; paper: string };

/** Written out in full: a serialized SVG can't see the page's CSS variables. Status colours come from lib/status-palette.ts. */
export const EXPORT_PALETTES: Record<ExportTheme, ExportPalette> = {
  light: { bg: "#F5F2EC", ocean: "#E9E6DF", land: "#DAD5C9", landStroke: "#F5F2EC", ink: "#15181E", muted: "#61656E", accent: "#E8532F", ...STATUS_PALETTE.light, surface: "#FFFFFF", paper: "#FFFDF8" },
  dark: { bg: "#0D1117", ocean: "#151B23", land: "#2A3440", landStroke: "#0D1117", ink: "#F2EFE9", muted: "#8E99A8", accent: "#FF6B45", ...STATUS_PALETTE.dark, surface: "#151B23", paper: "#1B232D" },
  transparent: { bg: null, ocean: "transparent", land: "#CFC9BB", landStroke: "#F5F2EC", ink: "#15181E", muted: "#61656E", accent: "#E8532F", ...STATUS_PALETTE.light, surface: "#FFFFFF", paper: "#FFFDF8" },
};

/** Splits text into lines of about `max` characters, on spaces, for SVG text that can't wrap by itself. */
export function wrapText(text: string, max: number, maxLines = 3) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    if (line && (line + " " + word).length > max) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1]!.replace(/[\s,.;:]+$/, "")}…`;
  return kept;
}
