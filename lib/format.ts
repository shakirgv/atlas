import { format as formatDateFns, isValid, parseISO, type Locale as DateFnsLocale } from "date-fns";
import { az as dfAz, enUS as dfEn, ru as dfRu, tr as dfTr } from "date-fns/locale";
import { DEFAULT_PREFS, type Prefs, type UnitPrefs } from "@/lib/prefs";
import { tr } from "@/lib/i18n";

/**
 * The one place dates, times, distances, temperatures, numbers, lists and names are formatted, following the
 * interface locale and Settings → Units & formats. Both are set once per render: the locale by the request
 * config on the server and by ClientLocale in the browser, the units in the app layout and AppShell, before
 * anything below renders, so server and browser print the same text. "Follow language" (the default) uses the
 * locale's own conventions; an explicit choice in Settings wins over the locale.
 */
let units: UnitPrefs = DEFAULT_PREFS.units;

/** The interface locale ("en", "ru", "en-XA"…). */
let locale = "en";
export function setFormatLocale(next: string) {
  locale = next;
}
export const formatLocale = () => locale;
/** A real BCP 47 tag for Intl (the en-XA pseudo-locale formats like English). */
export const intlTag = () => (locale === "en-XA" ? "en" : locale);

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

const DATE_FNS_LOCALES: Record<string, DateFnsLocale> = { en: dfEn, az: dfAz, ru: dfRu, tr: dfTr };
/** Month and day names for date-fns patterns ("MMM", "EEE") in the interface language. */
export const dateFnsLocale = (): DateFnsLocale => DATE_FNS_LOCALES[intlTag()] ?? dfEn;

/** date-fns `format` in the interface language. Use this, not date-fns directly, for anything with names in it. */
export function formatDate(d: Date, pattern: string) {
  return formatDateFns(d, pattern, { locale: dateFnsLocale() });
}

type DateStyle = Exclude<UnitPrefs["date"], "auto"> | "dot";
const PATTERNS: Record<DateStyle, { full: string; short: string; monthDay: string }> = {
  dmy: { full: "dd/MM/yyyy", short: "dd/MM", monthDay: "dd/MM" },
  mdy: { full: "MM/dd/yyyy", short: "MM/dd", monthDay: "MM/dd" },
  ymd: { full: "yyyy-MM-dd", short: "MM-dd", monthDay: "MM-dd" },
  text: { full: "dd MMM yyyy", short: "dd MMM", monthDay: "dd MMM" },
  dot: { full: "dd.MM.yyyy", short: "dd.MM", monthDay: "dd.MM" },
};

/** The date style in use: "Follow language" reads "8 Dec 2026" in English and "08.12.2026" in az, ru and tr. */
export function dateStyle(): DateStyle {
  if (units.date !== "auto") return units.date;
  return intlTag() === "en" ? "text" : "dot";
}
/** Whether dates are written with a month name ("8 Dec 2026") rather than all digits. */
export const textualDates = () => dateStyle() === "text";

/** The date-fns pattern for a full date ("8 Dec 2026", "08/12/2026"…). */
export const datePattern = () => PATTERNS[dateStyle()].full;
/** Day and month without the year. */
export const shortDatePattern = () => PATTERNS[dateStyle()].short;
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
  return d ? tr("units.dateTime", { date: formatDate(d, datePattern()), time: formatDate(d, timePattern()) }) : "—";
}

/** "14:20" or "2:20 PM" from "14:20" / "14:20:00". */
export function fmtClock(hhmm: string | null | undefined) {
  if (!hhmm) return "";
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return hhmm;
  if (units.time === "24h") return `${m[1]!.padStart(2, "0")}:${m[2]}`;
  return formatDate(new Date(2000, 0, 1, Number(m[1]) % 24, Number(m[2])), "h:mm a");
}

/** The locale numbers and money are written in: the Settings choice, or the interface language's own. */
function numberLocale() {
  if (units.number === "eu") return "fr-FR";
  if (units.number === "en") return "en-US";
  const tag = intlTag();
  return tag === "en" ? "en-US" : tag;
}
const numberFormats = new Map<string, Intl.NumberFormat>();

/** 1,234.5 or 1 234,5 (or 1.234,5 in Turkish). */
export function fmtNumber(n: number, maxDigits = 1, minDigits = 0) {
  const key = `${numberLocale()}-${maxDigits}-${minDigits}`;
  let f = numberFormats.get(key);
  if (!f) numberFormats.set(key, (f = new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: maxDigits, minimumFractionDigits: minDigits })));
  // Many locales group with a narrow no-break space; a plain one reads the same and copies cleanly.
  return f.format(n).replace(/[  ]/g, " ");
}

/** "45%" in the number style in use. */
export function fmtPercent(fraction: number, maxDigits = 0) {
  return new Intl.NumberFormat(numberLocale(), { style: "percent", maximumFractionDigits: maxDigits }).format(fraction).replace(/[  ]/g, " ");
}

/** The locale money and numbers are formatted in. */
export const moneyLocale = numberLocale;

export const KM_PER_MI = 1.609344;

/** "12 km" or "7.5 mi"; under 1 km, metres or feet. */
export function fmtDistance(km: number | null | undefined, opts: { digits?: number } = {}) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "—";
  if (units.distance === "mi") {
    const mi = km / KM_PER_MI;
    if (mi < 0.1) return tr("units.distanceFt", { value: fmtNumber(Math.round(mi * 5280), 0) });
    return tr("units.distanceMi", { value: fmtNumber(mi, opts.digits ?? (mi < 10 ? 1 : 0)) });
  }
  if (km < 1) return tr("units.distanceM", { value: fmtNumber(Math.round(km * 1000), 0) });
  return tr("units.distanceKm", { value: fmtNumber(km, opts.digits ?? (km < 10 ? 1 : 0)) });
}

/** The distance unit itself ("km" / "mi"), for logic. */
export const distanceUnit = () => units.distance;
/** The distance unit's label in the interface language, for inputs and axis titles. */
export const distanceUnitLabel = () => (units.distance === "mi" ? tr("units.mi") : tr("units.km"));

/** "21°C" or "70°F" from Celsius. */
export function fmtTemp(celsius: number | null | undefined, opts: { unit?: boolean } = {}) {
  if (celsius === null || celsius === undefined || !Number.isFinite(celsius)) return "—";
  const v = Math.round(units.temperature === "f" ? celsius * 1.8 + 32 : celsius);
  const value = fmtNumber(v, 0);
  if (opts.unit === false) return tr("units.degrees", { value });
  return units.temperature === "f" ? tr("units.tempF", { value }) : tr("units.tempC", { value });
}

/** "840 KB", "12.4 MB", "1.20 GB". */
export function fmtBytes(n: number) {
  if (n < 1024 * 1024) return tr("units.kilobytes", { value: fmtNumber(Math.max(n ? 1 : 0, Math.round(n / 1024)), 0) });
  if (n < 1024 ** 3) return tr("units.megabytes", { value: fmtNumber(n / 1024 / 1024, 1) });
  return tr("units.gigabytes", { value: fmtNumber(n / 1024 ** 3, 2, 2) });
}

/** "today", "tomorrow", "in 42 days", "3 days ago" in the interface language. */
export function fmtRelativeDays(days: number) {
  return new Intl.RelativeTimeFormat(intlTag(), { numeric: "auto" }).format(days, "day");
}

/** "3 hours ago", "in 2 weeks": the largest unit that fits, in the interface language. */
export function fmtRelativeTime(value: string | Date | null | undefined, now: Date = new Date()) {
  const d = toDate(value);
  if (!d) return "";
  const sec = Math.round((d.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(sec);
  const rtf = new Intl.RelativeTimeFormat(intlTag(), { numeric: "always" });
  if (abs < 60) return rtf.format(sec, "second");
  if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(sec / 86400), "day");
  if (abs < 86400 * 365) return rtf.format(Math.round(sec / (86400 * 30)), "month");
  return rtf.format(Math.round(sec / (86400 * 365)), "year");
}

/** "Rome, Paris and Oslo" (or "or" with `type: "disjunction"`) in the interface language. */
export function fmtList(items: string[], type: "conjunction" | "disjunction" | "unit" = "conjunction", style: "long" | "short" | "narrow" = "long") {
  return new Intl.ListFormat(intlTag(), { type, style }).format(items);
}

const collators = new Map<string, Intl.Collator>();
/** Sorts names the way the interface language does ("Ç" after "C" in Turkish, Cyrillic in order in Russian). */
export function compareText(a: string | null | undefined, b: string | null | undefined) {
  const tag = intlTag();
  let c = collators.get(tag);
  if (!c) collators.set(tag, (c = new Intl.Collator(tag, { sensitivity: "base", numeric: true })));
  return c.compare(a ?? "", b ?? "");
}

const displayNames = new Map<string, Intl.DisplayNames | null>();
function displayName(type: "region" | "language" | "currency", code: string | null | undefined): string | null {
  if (!code) return null;
  const key = `${intlTag()}-${type}`;
  let d = displayNames.get(key);
  if (d === undefined) {
    try {
      d = new Intl.DisplayNames([intlTag()], { type, fallback: "none" });
    } catch {
      d = null;
    }
    displayNames.set(key, d);
  }
  try {
    return d?.of(type === "region" || type === "currency" ? code.toUpperCase() : code) ?? null;
  } catch {
    return null;
  }
}
/** A country's name in the interface language ("DE" → "Germany", "Германия"), or null when Intl doesn't know it. */
export const regionName = (cca2: string | null | undefined) => displayName("region", cca2);
/** A language's name in the interface language ("ja" → "Japanese", "японский"). */
export const languageName = (code: string | null | undefined) => displayName("language", code);
/** A currency's name in the interface language ("EUR" → "Euro", "евро"). */
export const currencyName = (code: string | null | undefined) => displayName("currency", code);

/** January…December (or the short forms) in the interface language, standalone ("январь", not "января"). */
export function monthNames(width: "long" | "short" = "long") {
  const f = new Intl.DateTimeFormat(intlTag(), { month: width });
  return Array.from({ length: 12 }, (_, i) => f.format(new Date(2026, i, 15)));
}

/** Weekday names in the interface language, Sunday first (index = Date#getDay()). */
export function weekdayNames(width: "long" | "short" | "narrow" = "short") {
  const f = new Intl.DateTimeFormat(intlTag(), { weekday: width });
  // 2026-11-01 is a Sunday.
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(2026, 10, 1 + i)));
}
