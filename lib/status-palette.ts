/**
 * The map status colours, the one definition. app/globals.css repeats them as CSS variables
 * (--visited, --planned, --wishlist, --dream), and tests/status-palette.test.ts fails if the two drift apart.
 * Exported images and videos can't read CSS variables, so they take these values directly.
 *
 * Chosen to stay apart for colour-blind viewers: under deuteranopia, protanopia and tritanopia every pair
 * keeps a CIELAB distance of 18 or more, in both themes. Teal and amber differ in hue and lightness,
 * slate-violet and grey-blue mostly in lightness and saturation.
 */
import type { MapStatus } from "@/lib/map-status";

export type StatusPalette = Record<MapStatus, string>;

export const STATUS_PALETTE: Record<"light" | "dark", StatusPalette> = {
  light: { visited: "#0E7C7B", planned: "#E59A27", wishlist: "#7B6DB0", dream: "#97A3B4" },
  dark: { visited: "#2CC4B8", planned: "#F5B84B", wishlist: "#A597E0", dream: "#66768C" },
};

/** How much a country fill covers the base map: enough to read the status, little enough to see terrain and borders. */
export const FILL_OPACITY = 0.4;
export const FILL_OPACITY_HOVER = 0.58;
