import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TripPrint } from "@/components/trips/trip-print";
import { coverAttribution } from "@/lib/data";
import { getScope } from "@/lib/scope";
import { loadTripExport } from "@/lib/server/trip-export-data";
import { signPhotoPaths } from "@/lib/storage";
import { tripBudget, tripCoverPath } from "@/lib/trip-view";

export const metadata: Metadata = { get title() { return tr("pageTitles.printablePlan"); } };

export default async function TripPrintPage({ params, searchParams }: PageProps<"/trips/[id]/print">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const { supabase, scope } = await getScope();
  if (!scope.trips.some((t) => t.id === id)) notFound();
  const data = await loadTripExport(supabase, id);
  if (!data) notFound();
  const coverPath = tripCoverPath(data.trip, data.countries, data.cities);
  const [urls, attribution] = await Promise.all([signPhotoPaths(supabase, [coverPath]), coverAttribution(supabase, coverPath)]);

  const withMoney = query.budget === "1";
  const planned = new Map<string, number>();
  if (withMoney) for (const e of data.expenses) if (e.kind === "planned") planned.set(e.category, (planned.get(e.category) ?? 0) + Number(e.amount_base ?? 0));

  return (
    <TripPrint
      trip={data.trip}
      coverUrl={coverPath ? (urls[coverPath] ?? null) : null}
      attribution={attribution}
      countries={data.countries}
      cities={data.cities}
      days={data.days}
      items={data.items}
      bookings={withMoney ? data.bookings : data.bookings.map((b) => ({ ...b, cost: null }))}
      money={
        withMoney
          ? { total: tripBudget(data.trip, data.countries) || null, planned: [...planned].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount), currency: scope.baseCurrency }
          : null
      }
    />
  );
}
