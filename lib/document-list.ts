import { tr } from "@/lib/i18n";
import { differenceInCalendarDays } from "date-fns";
import { toDate } from "@/lib/dates";
import { normalizeDocumentType, DOCUMENT_TYPES, type DocumentType } from "@/lib/types";
import { VALIDITY_RED_DAYS } from "@/lib/document-types";

/** The fields the Documents list filters on; stored fields only, never file contents. */
export type ListDoc = {
  id: string;
  type: string;
  title: string;
  reference_no: string | null;
  expiry_date: string | null;
  sensitive: boolean;
  trip_id: string | null;
  trip_country_id: string | null;
  archived_at?: string | null;
  replaced_by?: string | null;
};

export type DocLinks = Record<string, { tripIds: string[]; bookingIds: string[] }>;

export type ExpiryFilter = "all" | "expired" | "soon" | "valid";
export type DocGroupBy = "type" | "trip" | "country";

export type DocFilters = {
  query: string;
  type: DocumentType | "all";
  tripId: string | "all";
  countryId: string | "all";
  expiry: ExpiryFilter;
  sensitiveOnly: boolean;
  archived: boolean;
};

export const NO_FILTERS: DocFilters = { query: "", type: "all", tripId: "all", countryId: "all", expiry: "all", sensitiveOnly: false, archived: false };

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Under 90 days counts as "soon", the same line the cards turn red at. */
export function expiryBucket(expiry: string | null, today: string): Exclude<ExpiryFilter, "all"> {
  const e = toDate(expiry);
  if (!e) return "valid";
  const left = differenceInCalendarDays(e, toDate(today)!);
  if (left < 0) return "expired";
  return left < VALIDITY_RED_DAYS ? "soon" : "valid";
}

export function filterDocuments<T extends ListDoc>(docs: T[], f: DocFilters, ctx: { today: string; links: DocLinks }): T[] {
  const q = fold(f.query.trim());
  return docs.filter((d) => {
    // Archived versions show only under the Archived filter, and then nothing else does.
    if (Boolean(d.archived_at) !== f.archived) return false;
    if (f.type !== "all" && normalizeDocumentType(d.type) !== f.type) return false;
    if (f.tripId !== "all" && d.trip_id !== f.tripId && !ctx.links[d.id]?.tripIds.includes(f.tripId)) return false;
    if (f.countryId !== "all" && d.trip_country_id !== f.countryId) return false;
    if (f.expiry !== "all" && expiryBucket(d.expiry_date, ctx.today) !== f.expiry) return false;
    if (f.sensitiveOnly && !d.sensitive) return false;
    if (q && !fold(d.title).includes(q) && !fold(d.reference_no ?? "").includes(q)) return false;
    return true;
  });
}

export type DocGroup<T> = { key: string; label: string; docs: T[] };

/** Groups in a stable order: types as listed, trips and countries in the order given, "Not linked" last. */
export function groupDocuments<T extends ListDoc>(
  docs: T[],
  by: DocGroupBy,
  ctx: { links: DocLinks; trips: { id: string; title: string }[]; countries: { id: string; name: string; flag: string }[]; typeLabel: (t: DocumentType) => string },
): DocGroup<T>[] {
  if (by === "type") {
    return DOCUMENT_TYPES.map((t) => ({ key: t, label: ctx.typeLabel(t), docs: docs.filter((d) => normalizeDocumentType(d.type) === t) })).filter((g) => g.docs.length);
  }
  const loose: T[] = [];
  const groups = new Map<string, T[]>();
  for (const d of docs) {
    const keys = by === "trip" ? [...new Set([d.trip_id, ...(ctx.links[d.id]?.tripIds ?? [])].filter((x): x is string => Boolean(x)))] : d.trip_country_id ? [d.trip_country_id] : [];
    if (!keys.length) loose.push(d);
    // A document used on two trips shows under both.
    for (const k of keys) groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  const named = by === "trip" ? ctx.trips.map((t) => ({ key: t.id, label: t.title })) : ctx.countries.map((c) => ({ key: c.id, label: `${c.flag} ${c.name}` }));
  const out: DocGroup<T>[] = named.filter((n) => groups.has(n.key)).map((n) => ({ ...n, docs: groups.get(n.key)! }));
  if (loose.length) out.push({ key: "none", label: by === "trip" ? tr("documents.list.notLinkedTrip") : tr("documents.list.notLinkedCountry"), docs: loose });
  return out;
}

/** Older versions of a document, newest first: each replaced one points at its successor. */
export function versionsOf<T extends ListDoc>(doc: T, all: T[]): T[] {
  const out: T[] = [];
  const seen = new Set([doc.id]);
  let current = doc.id;
  for (;;) {
    const prev = all.find((d) => d.replaced_by === current && !seen.has(d.id));
    if (!prev) return out;
    out.push(prev);
    seen.add(prev.id);
    current = prev.id;
  }
}
