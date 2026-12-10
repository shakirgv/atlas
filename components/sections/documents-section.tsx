import { loadGraph } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import { tripDocumentSlots } from "@/lib/document-slots";
import { documentWarnings } from "@/lib/document-warnings";
import { latestPassport, latestPassportExpiry } from "@/lib/entry";
import { isDreamTrip } from "@/lib/map-status";
import { bookingAttachments } from "@/lib/server/booking-attachments";
import { loadEntryRows } from "@/lib/server/entry-data";
import { homeOf, tripLegs } from "@/lib/trip-route";
import { getVaultState } from "@/lib/vault";
import { DocumentsView, type DocLinks, type TripSlots } from "@/components/documents/documents-view";
import type { SectionContext } from "./bookings-section";

export async function DocumentsSection({ supabase, scope, tripIds, showTrip, openId, tab }: SectionContext & { showTrip: boolean; openId?: string | string[]; tab?: string | string[] }) {
  const g = await loadGraph(supabase, scope.trips, tripIds, { documents: true, archivedDocuments: true, bookings: true, entries: true, days: true });
  const today = todayIso();
  // Documents not tied to a trip (passport, ID) always show; trip documents follow the trip filter.
  const docs = g.documents.filter((d) => !d.trip_id || tripIds.includes(d.trip_id));
  const live = g.documents.filter((d) => !d.archived_at);
  const trips = scope.trips.filter((t) => tripIds.includes(t.id));
  const dreamTripIds = new Set(scope.trips.filter(isDreamTrip).map((t) => t.id));
  const passportCountry = scope.settings?.passport_country ?? null;
  // Every trip's countries, so the table's trip filter works without a reload; the sidebar's trip is the default.
  const entryRows = await loadEntryRows(supabase, scope.trips, { today, passportExpiry: latestPassportExpiry(live), passportCountry });

  // What each document is linked to: its own trip, the trips of entry requirements and bookings that point at it.
  const attachments = await bookingAttachments(supabase, g.bookings.map((b) => b.id));
  const links: DocLinks = {};
  const link = (docId: string | null | undefined, tripId: string | null | undefined, booking?: string) => {
    if (!docId) return;
    const l = (links[docId] ??= { tripIds: [], bookingIds: [] });
    if (tripId && !l.tripIds.includes(tripId)) l.tripIds.push(tripId);
    if (booking && !l.bookingIds.includes(booking)) l.bookingIds.push(booking);
  };
  for (const d of docs) link(d.id, d.trip_id);
  for (const r of entryRows) link(r.documentId, r.tripId);
  for (const b of g.bookings) {
    link(b.document_id, b.trip_id, b.id);
    for (const id of attachments.get(b.id) ?? []) link(id, b.trip_id, b.id);
  }

  // "By trip": each real trip's required-document slots, as the country Documents tabs show them.
  const home = homeOf(scope.settings);
  const passport = latestPassport(live);
  const tripSlots: TripSlots[] = trips
    .filter((t) => !isDreamTrip(t) && t.status !== "completed")
    .map((t) => {
      const stops = g.countries.filter((c) => c.trip_id === t.id);
      const legs = tripLegs({ countries: stops, cities: g.cities, days: g.days, items: g.items, bookings: g.bookings, home });
      const byCountry = tripDocumentSlots({ trip: t, countries: stops, documents: live, passport, bookings: g.bookings, entries: g.entries, legs });
      const seen = new Set<string>();
      const slots: TripSlots["slots"] = [];
      for (const c of stops) {
        for (const s of byCountry[c.id] ?? []) {
          // Passport and insurance are asked for by every stop: once per trip is enough.
          const shared = s.key === "passport" || s.key === "insurance";
          const key = shared ? s.key : `${c.id}:${s.key}`;
          if (seen.has(key)) continue;
          seen.add(key);
          slots.push({ key, label: s.label, type: s.type, docId: s.doc?.id ?? null, docTitle: s.doc?.title ?? null, done: s.done, warning: s.warning, country: shared ? null : { id: c.id, name: c.name, flag: c.flag } });
        }
      }
      return { tripId: t.id, title: t.title, start: t.start_date, end: t.end_date, slots };
    })
    .filter((t) => t.slots.length);

  return (
    <DocumentsView
      documents={docs}
      vault={await getVaultState()}
      warnings={documentWarnings(live, showTrip ? scope.trips : trips, today)}
      trips={scope.trips.map((t) => ({ id: t.id, title: t.title, dream: dreamTripIds.has(t.id), start: t.start_date, end: t.end_date }))}
      countries={g.countries.map((c) => ({ id: c.id, name: c.name, flag: c.flag, tripId: c.trip_id }))}
      links={links}
      tripSlots={tripSlots}
      openId={typeof openId === "string" ? openId : null}
      initialTab={tab === "entry" ? "entry" : "documents"}
      entryRows={entryRows}
      entryDefaultTrip={scope.isAll ? null : (scope.activeTrip?.id ?? null)}
      passportCountry={passportCountry}
      suggestionsOn={(scope.settings as { visa_suggestions?: boolean } | null)?.visa_suggestions !== false}
      showTrip={showTrip}
      today={today}
    />
  );
}
