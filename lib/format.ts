import { format as formatDateFns, isValid, parseISO } from "date-fns";
import { DEFAULT_PREFS, type Prefs, type UnitPrefs } from "@/lib/prefs";

/**
 * The one place dates, times, distances, temperatures and numbers are formatted, following
 * Settings → Units & formats. The preferences are set once per render: in the app layout on the server
 * (Atlas has one account, so the request's settings are the only ones) and by UnitPrefsSync in the browser,
 * before anything below them renders, so server and browser print the same text.
 */
let units: UnitPrefs = DEFAULT_PREFS.units;

/** The interface locale ("en", "ru", "en-XA"…), set with the units: by the request config on the server, by UnitPrefsSync in the browser. */
let locale = "en";
export function setFormatLocale(next: string) {
  locale = next;
}
export const formatLocale = () => locale;

export function setUnitPrefs(next: UnitPrefs) {
  units = next;
}
export const unitPrefs = () => units;

/** Settings → Planning defaults, set at the same moments as the units. */
let planning: Prefs["planning"] = DEFAULT_PREFS.planning;
export function setPlanningPrefs(next: Prefs["planning"]) {
  planning = next;
}
export const planningPrefs = () => planning;

const PATTERNS: Record<UnitPrefs["date"], { full: string; short: string; monthDay: string }> = {
  dmy: { full: "dd/MM/yyyy", short: "dd/MM", monthDay: "dd/MM" },
  mdy: { full: "MM/dd/yyyy", short: "MM/dd", monthDay: "MM/dd" },
  ymd: { full: "yyyy-MM-dd", short: "MM-dd", monthDay: "MM-dd" },
  text: { full: "dd MMM yyyy", short: "dd MMM", monthDay: "dd MMM" },
};

/** The date-fns pattern for a full date ("8 Dec 2026", "08/12/2026"…). */
export const datePattern = () => PATTERNS[units.date].full;
/** Day and month without the year. */
export const shortDatePattern = () => PATTERNS[units.date].short;
/** "HH:mm" or "h:mm a". */
export const timePattern = () => (units.time === "12h" ? "h:mm a" : "HH:mm");
export const weekStartsOn = (): 0 | 1 => units.weekStart;
export const hour12 = () => units.time === "12h";

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  const d = parseISO(value);
  return isValid(d) ? d : null;
}

/** A date and a time: "8 Dec 2026, 14:20". */
export function fmtDateTime(value: string | Date | null | undefined) {
  const d = toDate(value);
  return d ? `${formatDateFns(d, datePattern())}, ${formatDateFns(d, timePattern())}` : "—";
}

/** "14:20" or "2:20 PM" from "14:20" / "14:20:00". */
export function fmtClock(hhmm: string | null | undefined) {
  if (!hhmm) return "";
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return hhmm;
  if (units.time === "24h") return `${m[1]!.padStart(2, "0")}:${m[2]}`;
  const h = Number(m[1]) % 24;
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

const numberLocale = () => (units.number === "eu" ? "fr-FR" : "en-US");
const numberFormats = new Map<string, Intl.NumberFormat>();

/** 1,234.5 or 1 234,5. */
export function fmtNumber(n: number, maxDigits = 1, minDigits = 0) {
  const key = `${numberLocale()}-${maxDigits}-${minDigits}`;
  let f = numberFormats.get(key);
  if (!f) numberFormats.set(key, (f = new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: maxDigits, minimumFractionDigits: minDigits })));
  // fr-FR groups with a narrow no-break space; a plain one reads the same and copies cleanly.
  return f.format(n).replace(/ /g, " ");
}

/** The locale money and numbers are formatted in. */
export const moneyLocale = numberLocale;

export const KM_PER_MI = 1.609344;

/** "12 km" or "7.5 mi"; under 1 km, metres or feet. */
export function fmtDistance(km: number | null | undefined, opts: { digits?: number } = {}) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "—";
  if (units.distance === "mi") {
    const mi = km / KM_PER_MI;
    if (mi < 0.1) return `${fmtNumber(Math.round(mi * 5280), 0)} ft`;
    return `${fmtNumber(mi, opts.digits ?? (mi < 10 ? 1 : 0))} mi`;
  }
  if (km < 1) return `${fmtNumber(Math.round(km * 1000), 0)} m`;
  return `${fmtNumber(km, opts.digits ?? (km < 10 ? 1 : 0))} km`;
}

/** The distance unit's label alone ("km" / "mi"), for inputs and axis titles. */
export const distanceUnit = () => units.distance;

/** "21°C" or "70°F" from Celsius. */
export function fmtTemp(celsius: number | null | undefined, opts: { unit?: boolean } = {}) {
  if (celsius === null || celsius === undefined || !Number.isFinite(celsius)) return "—";
  const v = units.temperature === "f" ? celsius * 1.8 + 32 : celsius;
  return `${Math.round(v)}°${opts.unit === false ? "" : units.temperature === "f" ? "F" : "C"}`;
}

/** "840 KB", "12.4 MB", "1.20 GB". */
export function fmtBytes(n: number) {
  if (n < 1024 * 1024) return `${fmtNumber(Math.max(n ? 1 : 0, Math.round(n / 1024)), 0)} KB`;
  if (n < 1024 ** 3) return `${fmtNumber(n / 1024 / 1024, 1)} MB`;
  return `${fmtNumber(n / 1024 ** 3, 2)} GB`;
}
