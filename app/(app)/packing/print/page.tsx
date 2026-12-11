import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getScope } from "@/lib/scope";
import { loadPackingData } from "@/lib/server/packing-data";
import { PrintPacking } from "@/components/packing/print-packing";

export const metadata: Metadata = { get title() { return tr("packing.print.pageTitle"); } };

const flag = (v: string | string[] | undefined, fallback: boolean) => (v === "1" ? true : v === "0" ? false : fallback);

export default async function PackingPrintPage({ searchParams }: PageProps<"/packing/print">) {
  const sp = await searchParams;
  const ctx = await getScope();
  const { scope, supabase } = ctx;
  const trip = scope.trips.find((t) => t.id === sp.trip) ?? scope.activeTrip ?? scope.trips[0];
  if (!trip) notFound();
  const data = await loadPackingData(supabase, scope, trip.id);
  if (!data) notFound();
  return (
    <PrintPacking
      data={data}
      initial={{
        list: sp.list === "shopping" ? "shopping" : "all",
        group: sp.group === "bag" ? "bag" : "category",
        notes: flag(sp.notes, true),
        quantities: flag(sp.quantities, true),
        hidePacked: flag(sp.hidePacked, false),
      }}
    />
  );
}
