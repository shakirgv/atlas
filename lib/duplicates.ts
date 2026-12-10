/**
 * Duplicate detection for Settings → Data cleanup. Pure, so tests can check it.
 * Names are compared after folding case, accents and punctuation, with a bigram (Dice) similarity.
 */
export const DUP_KINDS = ["trip", "country", "city", "place", "booking", "expense"] as const;
export type DupKind = (typeof DUP_KINDS)[number];

export function foldName(s: string | null | undefined) {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\(copy\)/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** 0..1, 1 for the same folded name. */
export function nameSimilarity(a: string | null | undefined, b: string | null | undefined) {
  const x = foldName(a).replace(/ /g, "");
  const y = foldName(b).replace(/ /g, "");
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const gx = grams(x);
  const gy = grams(y);
  let both = 0;
  for (const [g, n] of gx) both += Math.min(n, gy.get(g) ?? 0);
  return (2 * both) / (x.length - 1 + (y.length - 1));
}

/** Metres between two points. */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Order-independent key of a pair, as stored in duplicate_dismissals. */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

type PlaceLike = { name: string; lat: number | null; lng: number | null };
/** A very similar name, or a fairly similar one within 100 m. */
export function placesLookAlike(a: PlaceLike, b: PlaceLike) {
  const sim = nameSimilarity(a.name, b.name);
  if (sim >= 0.85) return true;
  if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) return false;
  return sim >= 0.5 && metresBetween({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }) <= 100;
}

/**
 * Every pair within each group that `same` accepts. Groups keep the work small: places are only compared
 * within one city, expenses within one trip.
 */
export function pairsWithin<T extends { id: string }>(groups: Map<string, T[]>, same: (a: T, b: T) => boolean, dismissed: Set<string>, limit = 200) {
  const out: [T, T][] = [];
  for (const list of groups.values()) {
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        if (dismissed.has(pairKey(list[i].id, list[j].id))) continue;
        if (same(list[i], list[j])) out.push([list[i], list[j]]);
        if (out.length >= limit) return out;
      }
  }
  return out;
}

export function groupBy<T>(rows: T[], key: (r: T) => string | null) {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (k === null) continue;
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}
