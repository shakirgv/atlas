import { tr } from "@/lib/i18n";
import { countryExtras } from "@/lib/country-extras";
import { countryFacts } from "@/lib/country-facts";
import type { CountryInfoOverride } from "@/lib/types";

/** Text fields I can override. Keys match the columns of `country_info_overrides`. */
export const INFO_TEXT_FIELDS = [
  "emergency_general",
  "emergency_police",
  "emergency_ambulance",
  "emergency_fire",
  "voltage",
  "frequency",
  "tipping",
  "tap_water",
  "sim_tips",
  "embassy_name",
  "embassy_phone",
  "embassy_email",
  "embassy_emergency_phone",
  "embassy_address",
  "embassy_url",
  "notes",
  "payments_cards",
  "payments_networks",
  "payments_cash",
  "payments_atm",
  "payments_cash_currency",
] as const;
export type InfoTextField = (typeof INFO_TEXT_FIELDS)[number];

export type Merged<T> = { value: T | null; edited: boolean };
export type MergedInfo = Record<InfoTextField, Merged<string>> & { plugs: Merged<string[]>; driving: "left" | "right" | null };

export type InfoOverride = Partial<Pick<CountryInfoOverride, InfoTextField | "plugs">> | null | undefined;

/** Layers the bundled baseline with my overrides. A blank override falls back to the baseline. */
export function mergeCountryInfo(code: string, override: InfoOverride): MergedInfo {
  const base = countryExtras(code);
  const pay = countryFacts(code).payments;
  const pick = (field: InfoTextField, baseline: string | null | undefined): Merged<string> => {
    const own = override?.[field]?.trim();
    return own ? { value: own, edited: true } : { value: baseline ?? null, edited: false };
  };
  const plugs = override?.plugs?.length ? override.plugs : null;
  return {
    emergency_general: pick("emergency_general", base?.emergency?.general),
    emergency_police: pick("emergency_police", base?.emergency?.police),
    emergency_ambulance: pick("emergency_ambulance", base?.emergency?.ambulance),
    emergency_fire: pick("emergency_fire", base?.emergency?.fire),
    voltage: pick("voltage", base?.voltage),
    frequency: pick("frequency", base?.frequency),
    tipping: pick("tipping", base?.tipping),
    tap_water: pick("tap_water", base?.tapWater),
    sim_tips: pick("sim_tips", null),
    embassy_name: pick("embassy_name", null),
    // Before migration 016 an email could sit in the phone field: show it where it belongs.
    ...embassyContacts(pick("embassy_phone", null), pick("embassy_email", null)),
    embassy_emergency_phone: pick("embassy_emergency_phone", null),
    embassy_address: pick("embassy_address", null),
    embassy_url: pick("embassy_url", null),
    notes: pick("notes", null),
    payments_cards: pick("payments_cards", pay?.cards),
    payments_networks: pick("payments_networks", pay?.networks),
    payments_cash: pick("payments_cash", pay?.cash),
    payments_atm: pick("payments_atm", pay?.atm),
    payments_cash_currency: pick("payments_cash_currency", pay?.cashCurrency),
    plugs: plugs ? { value: plugs, edited: true } : { value: base?.plugs ?? null, edited: false },
    driving: base?.driving ?? null,
  };
}

function embassyContacts(phone: Merged<string>, email: Merged<string>) {
  if (phone.value && !email.value && isEmail(phone.value)) return { embassy_phone: { value: null, edited: false }, embassy_email: phone };
  return { embassy_phone: phone, embassy_email: email };
}

export const PHONE_RE = /^\+?[\d\s\-()]{3,30}$/;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function isEmail(v: string) {
  return EMAIL_RE.test(v.trim());
}

/** Input checks for the contact fields; null when the value is fine. */
export function contactProblem(kind: "phone" | "email" | "url", v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  if (kind === "phone") return PHONE_RE.test(t) ? null : tr("countries.essentials.invalidPhone");
  if (kind === "email") return EMAIL_RE.test(t) ? null : tr("countries.essentials.invalidEmail");
  return safeUrl(t) ? null : tr("countries.essentials.invalidUrl");
}

/** `mailto:` link, or null when the value is not an email address. */
export function mailHref(v: string | null | undefined) {
  return v && isEmail(v) ? `mailto:${v.trim()}` : null;
}

const TAP_LABELS: Record<string, string> = {
  get safe() { return tr("countries.info.tap.safe"); },
  get caution() { return tr("countries.info.tap.caution"); },
  get unsafe() { return tr("countries.info.tap.unsafe"); },
};

const CARD_LABELS: Record<string, string> = {
  get yes() { return tr("countries.info.cards.yes"); },
  get limited() { return tr("countries.info.cards.limited"); },
  get no() { return tr("countries.info.cards.no"); },
};

/** "yes" / "limited" / "no", or my own words. */
export function cardsLabel(value: string | null) {
  return value ? (CARD_LABELS[value] ?? value) : null;
}

export function tapWaterLabel(value: string | null) {
  return value ? (TAP_LABELS[value] ?? value) : null;
}

/** `tel:` link for a typed number, or null when it holds no digits to dial. */
export function telHref(number: string | null | undefined) {
  const clean = (number ?? "").replace(/[^\d+*#]/g, "");
  return /\d/.test(clean) ? `tel:${clean}` : null;
}

/** Only http(s) links are ever rendered, so a saved value can't become a script link. */
export function safeUrl(url: string | null | undefined) {
  if (!url) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/** "a, b/c" → ["A", "B", "C"]: IEC plug letters, without duplicates. */
export function parsePlugs(text: string) {
  return Array.from(new Set(text.toUpperCase().split(/[^A-Z]+/).filter((p) => /^[A-O]$/.test(p))));
}
