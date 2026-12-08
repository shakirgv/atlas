import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { isMissingSchema } from "@/actions/_util";
import type { Trip } from "@/lib/types";
import { countryLanguageCodes, KNOWN_BY_DEFAULT, languageMeta, CARD_DIRECTIONS, type CardDirection } from "@/lib/language/catalog";
import { reviewDays, streak } from "@/lib/language/learn";
import { DEFAULT_LANGUAGE_SETTINGS, GOAL_PHRASES, type AlphabetProgress, type Card, type Language, type LanguageSettings, type LanguageSummary, type LanguageTrip, type Phrase } from "@/lib/language/types";

export class LanguageMigrationMissing extends Error {}

function rows<T>(r: { data: T[] | null; error: { message: string; code?: string } | null }): T[] {
  if (r.error) throw isMissingSchema(r.error) ? new LanguageMigrationMissing(r.error.message) : new Error(r.error.message);
  return r.data ?? [];
}

const dirs = (v: string[] | null | undefined): CardDirection[] | null => (v ? (v.filter((d) => (CARD_DIRECTIONS as readonly string[]).includes(d)) as CardDirection[]) : null);

export function toSettings(r: Record<string, unknown> | null | undefined): LanguageSettings {
  if (!r) return DEFAULT_LANGUAGE_SETTINGS;
  return {
    directions: dirs(r.directions as string[]) ?? DEFAULT_LANGUAGE_SETTINGS.directions,
    typing: Boolean(r.typing),
    new_per_day: Number(r.new_per_day ?? 10),
    goal_minutes: Number(r.goal_minutes ?? 5),
    reminder_on: Boolean(r.reminder_on),
    reminder_time: String(r.reminder_time ?? "20:00"),
    quiet_start: (r.quiet_start as string | null) ?? null,
    quiet_end: (r.quiet_end as string | null) ?? null,
    tts_rate: Number(r.tts_rate ?? 1),
    show_translit: r.show_translit !== false,
  };
}

export function toLanguage(r: Record<string, unknown>): Language {
  return {
    code: r.code as string,
    name: r.name as string,
    script: r.script as string,
    countries: (r.countries as string[]) ?? [],
    voice_uri: (r.voice_uri as string | null) ?? null,
    directions: dirs(r.directions as string[] | null),
    typing: (r.typing as boolean | null) ?? null,
    new_per_day: (r.new_per_day as number | null) ?? null,
    goal_minutes: (r.goal_minutes as number | null) ?? null,
    known: Boolean(r.known),
    alphabet_progress: (r.alphabet_progress as AlphabetProgress) ?? {},
  };
}

export const toCard = (r: Record<string, unknown>): Card => ({
  id: r.id as string,
  phrase_id: r.phrase_id as string,
  language: r.language as string,
  direction: r.direction as CardDirection,
  ease: Number(r.ease),
  interval_days: Number(r.interval_days),
  reps: Number(r.reps),
  lapses: Number(r.lapses),
  due_at: r.due_at as string,
  last_review_at: (r.last_review_at as string | null) ?? null,
});

const dayIn = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** Upcoming or ongoing real (non-sample) trips and their country codes. */
export async function upcomingTrips(db: ServerSupabase, trips: Trip[], today: string): Promise<LanguageTrip[]> {
  const live = trips.filter((t) => !t.is_sample && t.status !== "completed" && t.start_date && (t.end_date ?? t.start_date) >= today);
  if (!live.length) return [];
  const tcs = rows(await db.from("trip_countries").select("trip_id, country_code").in("trip_id", live.map((t) => t.id)));
  return live
    .map((t) => ({ id: t.id, title: t.title, start: t.start_date!, countries: [...new Set(tcs.filter((c) => c.trip_id === t.id).map((c) => c.country_code.trim()))] }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

export type LanguageData = { settings: LanguageSettings; languages: LanguageSummary[]; tz: string; today: string };

/**
 * Everything the Language overview and the dashboard card need. Languages of upcoming real trips are
 * added automatically (once), so their phrases and goals have a home.
 */
export async function loadLanguageData(db: ServerSupabase, a: { trips: Trip[]; tz: string | null | undefined }): Promise<LanguageData> {
  const tz = a.tz || "UTC";
  const today = dayIn(new Date().toISOString(), tz);
  const [settingsRow, langRows, trips] = await Promise.all([db.from("language_settings").select("*").maybeSingle(), db.from("languages").select("*").order("created_at"), upcomingTrips(db, a.trips, today)]);
  if (settingsRow.error && isMissingSchema(settingsRow.error)) throw new LanguageMigrationMissing(settingsRow.error.message);
  const created = new Map<string, string>();
  const keep = (rs: Record<string, unknown>[]) =>
    rs.map((r) => {
      created.set(r.code as string, r.created_at as string);
      return toLanguage(r);
    });
  let languages = keep(rows(langRows) as Record<string, unknown>[]);

  const tripLangs = new Map<string, LanguageTrip[]>();
  for (const t of trips) for (const c of t.countries) for (const code of countryLanguageCodes(c)) tripLangs.set(code, [...(tripLangs.get(code) ?? []).filter((x) => x.id !== t.id), t]);
  const missing = [...tripLangs.keys()].filter((code) => !KNOWN_BY_DEFAULT.includes(code) && !languages.some((l) => l.code === code) && languageMeta(code));
  if (missing.length) {
    const inserted = await db
      .from("languages")
      .upsert(
        missing.map((code) => ({ code, name: languageMeta(code)!.name, script: languageMeta(code)!.script, countries: [...new Set(tripLangs.get(code)!.flatMap((t) => t.countries).filter((c) => countryLanguageCodes(c).includes(code)))] })),
        { onConflict: "user_id,code", ignoreDuplicates: true },
      )
      .select("*");
    languages = [...languages, ...keep(rows(inserted) as Record<string, unknown>[])];
  }
  if (!languages.length) return { settings: toSettings(settingsRow.data), languages: [], tz, today };

  const codes = languages.map((l) => l.code);
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString();
  const [phrases, cards, reviews] = await Promise.all([
    db.from("phrases").select("id, language").in("language", codes),
    db.from("srs_cards").select("id, phrase_id, language, reps, due_at, last_review_at").in("language", codes),
    db.from("srs_reviews").select("card_id, language, reviewed_at, duration_ms").in("language", codes).gte("reviewed_at", since),
  ]);
  const P = rows(phrases);
  const C = rows(cards);
  const R = rows(reviews);
  const settings = toSettings(settingsRow.data);
  const now = Date.now();
  const firstReview = new Map<string, string>();
  for (const r of R) if (!firstReview.has(r.card_id) || r.reviewed_at < firstReview.get(r.card_id)!) firstReview.set(r.card_id, r.reviewed_at);

  const summaries = languages.map((l): LanguageSummary => {
    const cs = C.filter((c) => c.language === l.code);
    const rs = R.filter((r) => r.language === l.code);
    const newPerDay = l.new_per_day ?? settings.new_per_day;
    const startedToday = cs.filter((c) => firstReview.get(c.id) && dayIn(firstReview.get(c.id)!, tz) === today).length;
    const fresh = cs.filter((c) => !c.last_review_at).length;
    const due = cs.filter((c) => c.last_review_at && Date.parse(c.due_at) <= now).length;
    const todays = rs.filter((r) => dayIn(r.reviewed_at, tz) === today);
    const ts = tripLangs.get(l.code) ?? [];
    const first = ts[0];
    return {
      ...l,
      phraseCount: P.filter((p) => p.language === l.code).length,
      learned: new Set(cs.filter((c) => c.reps > 0).map((c) => c.phrase_id)).size,
      dueToday: due,
      newAvailable: Math.min(fresh, Math.max(0, newPerDay - startedToday)),
      streak: streak(reviewDays(rs.map((r) => r.reviewed_at), tz), today),
      minutesToday: Math.round(todays.reduce((s, r) => s + r.duration_ms, 0) / 60_000),
      reviewedToday: todays.length > 0,
      trips: ts,
      goal: first && !l.known ? { target: GOAL_PHRASES, departure: first.start, tripTitle: first.title, startedOn: dayIn(created.get(l.code) ?? new Date().toISOString(), tz) } : null,
    };
  });
  // Trip languages first (soonest departure), then the rest in the order they were added.
  summaries.sort((x, y) => (x.trips[0]?.start ?? "9999").localeCompare(y.trips[0]?.start ?? "9999"));
  return { settings, languages: summaries, tz, today };
}

/** Phrases for some languages, favorites first, then by category order and creation. */
export async function loadPhrases(db: ServerSupabase, codes: string[], opts?: { category?: string; favoritesOnly?: boolean }): Promise<Phrase[]> {
  if (!codes.length) return [];
  let q = db.from("phrases").select("*").in("language", codes);
  if (opts?.category) q = q.eq("category", opts.category);
  if (opts?.favoritesOnly) q = q.eq("favorite", true);
  return rows(await q.order("favorite", { ascending: false }).order("created_at")) as Phrase[];
}

export async function loadLanguage(db: ServerSupabase, code: string, tz: string | null | undefined) {
  const [lang, settings, phrases, cards, reviews] = await Promise.all([
    db.from("languages").select("*").eq("code", code).maybeSingle(),
    db.from("language_settings").select("*").maybeSingle(),
    loadPhrases(db, [code]),
    db.from("srs_cards").select("*").eq("language", code),
    db.from("srs_reviews").select("card_id, reviewed_at").eq("language", code),
  ]);
  if (lang.error) throw isMissingSchema(lang.error) ? new LanguageMigrationMissing(lang.error.message) : new Error(lang.error.message);
  return {
    language: lang.data ? toLanguage(lang.data as Record<string, unknown>) : null,
    settings: toSettings(settings.data),
    phrases,
    cards: rows(cards).map((r) => toCard(r as Record<string, unknown>)),
    newStartedToday: startedToday(rows(reviews), tz || "UTC"),
  };
}

/** Languages for a country: its saved languages (by country link) or, failing that, the country facts. */
export async function languagesForCountry(db: ServerSupabase, cca2: string): Promise<string[]> {
  const res = await db.from("languages").select("code, countries");
  if (res.error) return countryLanguageCodes(cca2);
  const linked = (res.data ?? []).filter((l) => (l.countries ?? []).includes(cca2)).map((l) => l.code);
  return linked.length ? linked : countryLanguageCodes(cca2);
}

/** Cards whose first review ever was today: new cards already started, for the daily new-card limit. */
export function startedToday(reviews: { card_id: string; reviewed_at: string }[], tz: string) {
  const first = new Map<string, string>();
  for (const r of reviews) if (!first.has(r.card_id) || r.reviewed_at < first.get(r.card_id)!) first.set(r.card_id, r.reviewed_at);
  const today = dayIn(new Date().toISOString(), tz);
  return [...first.values()].filter((d) => dayIn(d, tz) === today).length;
}
