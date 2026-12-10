import { cookies } from "next/headers";
import { AppShell } from "@/components/shell/app-shell";
import { SetupRequired } from "@/components/common/setup-required";
import { isSupabaseConfigured } from "@/lib/config";
import { getScope } from "@/lib/scope";
import { countryFlag, countryName } from "@/lib/countries";
import type { CityOption, CountryOption } from "@/lib/types";
import { getVaultState } from "@/lib/vault";
import { isSharingEnabled } from "@/lib/supabase/admin";
import { PracticeReminder } from "@/components/language/practice-reminder";
import { EventReminderNotifier } from "@/components/events/event-reminder-notifier";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  if (!isSupabaseConfigured) return <SetupRequired />;
  const { supabase, scope } = await getScope();
  const cookieStore = await cookies();

  const [{ data: tcs }, { data: cities }, vault] = await Promise.all([
    scope.tripIds.length
      ? supabase.from("trip_countries").select("id, trip_id, country_code, order_index, arrive_date, depart_date, status").in("trip_id", scope.tripIds).order("order_index")
      : { data: [] },
    // Every city of this user, narrowed below, so this doesn't have to wait for the countries first.
    supabase.from("cities").select("id, trip_country_id, name, lat, lng, order_index, arrive_date, depart_date, timezone").order("order_index"),
    getVaultState(),
  ]);
  const tcIds = new Set((tcs ?? []).map((t) => t.id));

  const tripOrder = new Map(scope.trips.map((t, i) => [t.id, i]));
  const countries: CountryOption[] = (tcs ?? [])
    .map((t) => ({ ...t, country_code: t.country_code.trim(), name: countryName(t.country_code.trim()), flag: countryFlag(t.country_code.trim()) }))
    .sort((a, b) => (tripOrder.get(a.trip_id) ?? 0) - (tripOrder.get(b.trip_id) ?? 0) || a.order_index - b.order_index);
  const codeById = new Map(countries.map((c) => [c.id, c.country_code]));
  const cityOptions: CityOption[] = (cities ?? [])
    .filter((c) => tcIds.has(c.trip_country_id))
    .map((c) => ({ id: c.id, trip_country_id: c.trip_country_id, name: c.name, lat: c.lat, lng: c.lng, country_code: codeById.get(c.trip_country_id) ?? "", arrive_date: c.arrive_date, depart_date: c.depart_date, tz: c.timezone }))
    .sort((a, b) => countries.findIndex((x) => x.id === a.trip_country_id) - countries.findIndex((x) => x.id === b.trip_country_id));

  return (
    <AppShell
      sidebarCollapsed={cookieStore.get("sidebar")?.value === "collapsed"}
      workspace={{
        userId: scope.userId,
        email: scope.email,
        settings: scope.settings,
        baseCurrency: scope.baseCurrency,
        displayName: scope.settings?.display_name ?? "",
        trips: scope.trips.map((t) => ({ id: t.id, title: t.title, status: t.status, start_date: t.start_date, end_date: t.end_date, is_sample: t.is_sample })),
        activeTripId: scope.activeTrip?.id ?? null,
        isAll: scope.isAll,
        countries,
        cities: cityOptions,
        vault,
        sharingEnabled: isSharingEnabled(),
      }}
    >
      <PracticeReminder />
      <EventReminderNotifier />
      {children}
    </AppShell>
  );
}
