import { tr } from "@/lib/i18n";
/**
 * "Local info" for a city: getting around, neighbourhoods, safety and etiquette, useful links. It starts
 * empty and only holds what I typed. Stored as JSON in `cities.local_info`. Pure: server, browser, tests.
 */
import { z } from "zod";
import { safeUrl } from "@/lib/country-info";

export const CITY_TEXT_FIELDS = ["transit", "payment", "taxi", "walking", "safety"] as const;
export type CityTextField = (typeof CITY_TEXT_FIELDS)[number];
export const CITY_LINK_FIELDS = ["tourism_url", "transit_map_url"] as const;
export type CityLinkField = (typeof CITY_LINK_FIELDS)[number];

export type Neighbourhood = { name: string; note: string };
export type CityInfo = Partial<Record<CityTextField | CityLinkField, string>> & { neighbourhoods?: Neighbourhood[] };

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);
const link = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .transform((v) => v || null)
  .refine((v) => !v || safeUrl(v), { error: () => tr("errors.server.cityInfo.enterAWebAddressLike") });

export const cityInfoPatchSchema = z
  .object({
    transit: text(500),
    payment: text(300),
    taxi: text(300),
    walking: text(500),
    safety: text(1500),
    tourism_url: link,
    transit_map_url: link,
    neighbourhoods: z
      .array(z.object({ name: z.string().trim().min(1).max(80), note: z.string().trim().max(240) }))
      .max(30),
  })
  .partial()
  .strict();
export type CityInfoPatch = z.input<typeof cityInfoPatchSchema>;

export const transferNotesSchema = z.array(z.object({ point: z.string().trim().min(1).max(120), note: z.string().trim().max(300) })).max(10);
export type TransferNote = z.output<typeof transferNotesSchema>[number];

/** The stored JSON as a clean CityInfo: unknown keys and wrong shapes are dropped. */
export function readCityInfo(raw: unknown): CityInfo {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: CityInfo = {};
  for (const k of [...CITY_TEXT_FIELDS, ...CITY_LINK_FIELDS]) if (typeof o[k] === "string" && o[k].trim()) out[k] = o[k].trim();
  if (Array.isArray(o.neighbourhoods)) {
    const list = o.neighbourhoods.flatMap((n): Neighbourhood[] => {
      const r = n as Partial<Neighbourhood> | null;
      return r && typeof r.name === "string" && r.name.trim() ? [{ name: r.name.trim(), note: typeof r.note === "string" ? r.note.trim() : "" }] : [];
    });
    if (list.length) out.neighbourhoods = list;
  }
  return out;
}

export function readTransferNotes(raw: unknown): TransferNote[] {
  const parsed = transferNotesSchema.safeParse(Array.isArray(raw) ? raw : []);
  return parsed.success ? parsed.data : [];
}

/** Applies a patch to the stored JSON. A null or empty value removes the field. */
export function mergeCityInfo(current: unknown, patch: z.output<typeof cityInfoPatchSchema>): CityInfo {
  const next: Record<string, unknown> = { ...readCityInfo(current) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || (Array.isArray(v) && !v.length)) delete next[k];
    else next[k] = v;
  }
  return next as CityInfo;
}

export const hasCityInfo = (info: CityInfo) => Object.keys(info).length > 0;

type Topic = CityTextField;
const TOPIC_WORDS: Record<Topic, RegExp> = {
  transit: /\b(metro|subway|tram|trolleybus|bus(es)?|public transport|suburban train|commuter)\b/i,
  payment: /\b(troika|transport card|travel card|ticket|top[- ]?up|podorozhnik|contactless)\b/i,
  taxi: /\b(taxi|yandex go|yandex taxi|uber|bolt|cab)\b/i,
  walking: /\b(walk|walking|on foot|pedestrian|stroll)\b/i,
  safety: /\b(safe|safety|scam|pickpocket|careful|avoid|etiquette|tip(ping)?|police|dangerous|beware)\b/i,
};

/**
 * Lines of my own notes that touch a topic, offered as a start for an empty field. Nothing is added by
 * itself: the person decides. Markdown bullets and headings are stripped.
 */
export function noteSuggestions(notes: string | null | undefined, topic: Topic, limit = 2): string[] {
  if (!notes) return [];
  const re = TOPIC_WORDS[topic];
  const lines = notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*+•]|\d+[.)]|#{1,6})\s*/, "").trim())
    .filter((l) => l.length >= 8 && l.length <= 300 && re.test(l));
  return [...new Set(lines)].slice(0, limit);
}

/** Plain lines for the printed country card. */
export function cityInfoLines(info: CityInfo): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const add = (label: string, v: string | undefined) => v && rows.push({ label, value: v });
  add(tr("cities.localInfo.publicTransport"), info.transit);
  add(tr("cities.localInfo.card"), info.payment);
  add(tr("cities.localInfo.taxi"), info.taxi);
  add(tr("cities.localInfo.walking"), info.walking);
  if (info.neighbourhoods?.length) rows.push({ label: tr("cities.localInfo.neighbourhoods"), value: info.neighbourhoods.map((n) => (n.note ? `${n.name}: ${n.note}` : n.name)).join("; ") });
  add(tr("cities.localInfo.safety"), info.safety);
  add(tr("cities.localInfo.tourismSite"), info.tourism_url);
  add(tr("cities.localInfo.transitMap"), info.transit_map_url);
  return rows;
}
