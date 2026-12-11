import { tr } from "@/lib/i18n";
/**
 * Turning a TomTom point of interest into what the Add place dialog fills in:
 * our category, opening hours as text, a website with a scheme. Pure, so every rule is tested.
 */
import type { PlaceCategory } from "@/lib/types";

const RULES: [PlaceCategory, RegExp][] = [
  // A "cafe pub" is a cafe, so cafes are asked first.
  ["cafe", /cafe|café|coffee|tea.?house|bakery|patisserie|dessert|ice.?cream/],
  ["nightlife", /night|\bbar\b|\bpub\b|club|disco|lounge/],
  ["food", /restaurant|food|dining|eatery|fast.?food|bistro|pizzeria|canteen/],
  ["museum", /museum|gallery|exhibition/],
  ["stay", /hotel|motel|hostel|lodging|accommodation|apartment|guest.?house|resort|camping|campsite/],
  ["transport", /airport|railway|train.?station|metro|subway|bus.?station|bus.?stop|ferry|public.?transport|taxi|car.?rental/],
  ["shopping", /shop|mall|market|store|boutique|supermarket|department/],
  ["nature", /(?<!amusement )(?<!theme )park|nature|beach|garden|mountain|lake|waterfall|natural|forest|hiking|viewpoint|cave|island/],
  ["sight", /tourist|attraction|monument|historic|heritage|church|cathedral|temple|mosque|synagogue|castle|palace|landmark|memorial|square|fort|ruins|bridge|tower/],
  ["activity", /amusement|theatre|theater|cinema|sport|stadium|spa|entertainment|leisure|activity|zoo|aquarium|tour|casino|bowling/],
];

/** Our category for a point of interest, or null when its categories say nothing useful. */
export function mapPoiCategory(categories: (string | null | undefined)[]): PlaceCategory | null {
  const text = categories.filter(Boolean).join(" ").toLowerCase().replace(/_/g, " ");
  if (!text) return null;
  return RULES.find(([, re]) => re.test(text))?.[0] ?? null;
}

type TomTomTime = { date?: string; hour: number; minute: number };
export type TomTomHours = { mode?: string; timeRanges?: { startTime: TomTomTime; endTime: TomTomTime }[] };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const hhmm = (t: TomTomTime) => `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
// Monday = 0, from the calendar date in the place's own time.
const weekdayIndex = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;

/** "Daily 09:00–18:00" or "Mon–Fri 09:00–17:00, Sat 10:00–14:00". Days with no hours are left out (closed). */
export function formatOpeningHours(hours: TomTomHours | null | undefined): string | null {
  const ranges = hours?.timeRanges ?? [];
  if (!ranges.length) return null;
  const byDay = new Map<number, string[]>();
  for (const r of ranges) {
    if (!r.startTime.date) continue;
    const d = weekdayIndex(r.startTime.date);
    const text = `${hhmm(r.startTime)}–${hhmm(r.endTime)}`;
    const list = byDay.get(d) ?? [];
    if (!list.includes(text)) list.push(text);
    byDay.set(d, list);
  }
  if (!byDay.size) return null;
  const rows = [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([d, t]) => ({ d, text: t.join(", ") }));
  // Neighbouring days with the same hours fold into one span.
  const spans: { from: number; to: number; text: string }[] = [];
  for (const r of rows) {
    const last = spans.at(-1);
    if (last && last.text === r.text && last.to === r.d - 1) last.to = r.d;
    else spans.push({ from: r.d, to: r.d, text: r.text });
  }
  if (spans.length === 1 && spans[0]!.to - spans[0]!.from === 6) return tr("lib.poi.daily", { text: spans[0]!.text });
  return spans.map((s) => `${s.from === s.to ? DAYS[s.from] : `${DAYS[s.from]}–${DAYS[s.to]}`} ${s.text}`).join(", ");
}

/** A website as a link: TomTom often leaves the scheme off. */
export function normalizeWebsite(url: string | null | undefined): string | null {
  const v = url?.trim();
  if (!v) return null;
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}
