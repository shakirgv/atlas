import { loadGraph } from "@/lib/data";
import { todayIso } from "@/lib/dates";
import { documentWarnings } from "@/lib/document-warnings";
import { entryOverview, latestPassportExpiry } from "@/lib/entry";
import { isDreamTrip } from "@/lib/map-status";
import { getVaultState } from "@/lib/vault";
import { DocumentsView } from "@/components/documents/documents-view";
import type { SectionContext } from "./bookings-section";

export async function DocumentsSection({ supabase, scope, tripIds, showTrip, openId, tab }: SectionContext & { showTrip: boolean; openId?: string | string[]; tab?: string | string[] }) {
  const g = await loadGraph(supabase, scope.trips, tripIds, { documents: true, entries: true });
  const today = todayIso();
  // Documents not tied to a trip (passport, ID) always show; trip documents follow the trip filter.
  const docs = g.documents.filter((d) => !d.trip_id || tripIds.includes(d.trip_id));
  const trips = scope.trips.filter((t) => tripIds.includes(t.id));
  const dreamTripIds = new Set(scope.trips.filter(isDreamTrip).map((t) => t.id));
  return (
    <DocumentsView
      documents={docs}
      vault={await getVaultState()}
      warnings={documentWarnings(g.documents, showTrip ? scope.trips : trips, today)}
      trips={scope.trips.map((t) => ({ id: t.id, title: t.title, dream: dreamTripIds.has(t.id), start: t.start_date, end: t.end_date }))}
      countries={g.countries.map((c) => ({ id: c.id, name: c.name, flag: c.flag }))}
      openId={typeof openId === "string" ? openId : null}
      initialTab={tab === "entry" ? "entry" : "documents"}
      entryRows={entryOverview(g.countries, g.entries, { today, passportExpiry: latestPassportExpiry(g.documents), passportCountry: scope.settings?.passport_country, dreamTripIds })}
      showTrip={showTrip}
    />
  );
}
