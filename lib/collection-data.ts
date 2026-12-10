/**
 * The small built-in collections, safe for the browser: capitals (~9 KB) and the Seven Wonders. The UNESCO
 * list (~100 KB) is read on the server only (lib/server/collections.ts).
 * Snapshots from Wikidata (CC0) by scripts/gen-collections.mjs; the date is in data/collections.meta.json.
 */
import capitalRows from "@/data/capitals.json";
import meta from "@/data/collections.meta.json";
import { capitalItems, type CapitalRow } from "@/lib/collections";

export const CAPITALS = capitalItems(capitalRows as unknown as CapitalRow[]);

/** UN countries the capitals snapshot has a capital for. */
export const CAPITAL_COUNTRIES = [...new Set(CAPITALS.flatMap((c) => c.countries))];

/** The day the Wikidata snapshot was taken, YYYY-MM-DD. */
export const COLLECTIONS_SNAPSHOT: string = meta.snapshot;
