import { getTranslations } from "next-intl/server";
import { flightLegs, jetLagReminder } from "@/lib/jetlag-legs";
import { plansFor } from "@/lib/jetlag-plan";
import { countryTabHref } from "@/lib/country-tabs";
import { stopLegPrices, tripLegCosts } from "@/lib/leg-costs";
import { getScope, pickDefaultTrip } from "@/lib/scope";
import { loadGraph } from "@/lib/data";
import { loadPromptDays } from "@/lib/server/memory-prompt";
import { loadMapData } from "@/lib/map-data";
import { isDreamTrip } from "@/lib/map-status";
import { visitCheck, type PlaceDayRef } from "@/lib/place-status";
import { buildAlerts, expiringDocuments, mustSeeAlerts, ticketAlerts } from "@/lib/alerts";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { normalizeDocumentType } from "@/lib/types";
import { entryOverview, latestPassport, latestPassportExpiry } from "@/lib/entry";
import { tripDocumentSlots } from "@/lib/document-slots";
import { cashNeeds, cashPlan, categoryLimitRows, categoryTotals, parseCategoryLimits, placesOf, summarizeBudget, todayAllowance } from "@/lib/budget";
import { budgetAlerts, CASH_ALERT_DAYS } from "@/lib/budget-alerts";
import { crossingLegs, legLabel } from "@/lib/leg-costs";
import { daysBetween, daysUntil, shiftIso, todayIso } from "@/lib/dates";
import { HOLIDAY_LEAD_DAYS, holidayAlerts, inspirationAlerts } from "@/lib/events/heads-up";
import { Dashboard } from "@/components/dashboard/dashboard";
import { packingReminders } from "@/lib/packing-reminders";
import type { NextDestinationData } from "@/components/dashboard/next-destination-card";
import { isHomeCity, nextDestination } from "@/lib/next-destination";
import { routesForTrips } from "@/lib/server/route-data";
import { loadCash, noCardCountries, tripCurrencies } from "@/lib/server/cash";
import { loadOnThisDay, loadRecapYears } from "@/lib/server/recap";
import { recapEntry } from "@/lib/recap";
import { closingPrompt, hotelNames } from "@/lib/closing-notes";
import { loadLanguageData } from "@/lib/server/language";
import { dayTimeline } from "@/lib/timeline";
import { getLiveRates, getRates } from "@/lib/fx";
import { destinationCurrency, goodToKnow } from "@/lib/good-to-know";
import { tripChecks, tripDates } from "@/lib/trip-checks";
import { bookingAlerts, upcomingCheckIns, type AlertBooking } from "@/lib/booking-alerts";
import { applyHeadsUpPrefs } from "@/lib/heads-up-prefs";
import { readPrefs } from "@/lib/prefs";
import { zonesOf } from "@/lib/booking-place";
import { placeContext } from "@/lib/server/booking-context";
import { tripProgress } from "@/lib/trip-progress";
import { homeOf, tripLegs } from "@/lib/trip-route";
import { dailyBudget } from "@/lib/dashboard-budget";
import { HOME_CITY } from "@/lib/next-destination";
import { computeStats } from "@/lib/dashboard-stats";
import { loadPhotoStrip, loadStatRows } from "@/lib/server/dashboard-stats";
import { loadDishRows } from "@/lib/server/food";

export default async function DashboardPage() {
  const tx = await getTranslations();
  const { supabase, scope } = await getScope();
  const todayDate = todayIso();
  const [g, map, cash, onThisDay, recapYears, reviews, lang, statData, promptDays, dishRows] = await Promise.all([
    loadGraph(supabase, scope.trips, scope.tripIds, { days: true, places: true, expenses: true, memories: true, documents: true, bookings: true, entries: true, packing: true }),
    loadMapData(supabase, scope),
    loadCash(supabase, scope.baseCurrency),
    loadOnThisDay(supabase, todayDate),
    loadRecapYears(supabase, scope.trips.filter((t) => !t.is_sample), todayDate),
    supabase.from("country_reviews").select("trip_country_id, completed_at, dismissed_at"),
    // Language goals are optional: before 010_language.sql runs (or on any error) the card just stays hidden.
    loadLanguageData(supabase, { trips: scope.trips, tz: scope.settings?.home_timezone }).catch(() => null),
    loadStatRows(supabase, scope.trips),
    loadPromptDays(supabase, scope.trips.filter((t) => scope.tripIds.includes(t.id))),
    // The Food log; before 034_food.sql (or on any error) the trip card just has no dishes pill.
    loadDishRows(supabase).catch(() => ({ missing: true, rows: [] })),
  ]);
  const today = todayDate;
  // No table means the SQL file hasn't been run yet, and asking would only end in an error.
  const left = reviews.error ? null : closingPrompt(g.countries, reviews.data ?? [], today);
  const leftPlaces = left ? g.places.filter((p) => g.cities.some((c) => c.id === p.city_id && c.trip_country_id === left.id)) : [];
  const ongoing = g.countries.find((c) => c.display === "ongoing");
  const upcoming = g.countries.filter((c) => c.arrive_date && c.arrive_date > today).sort((a, b) => a.arrive_date!.localeCompare(b.arrive_date!))[0];
  const nextStop = ongoing ?? upcoming ?? null;

  // One entry per date: a travel day has a row per country, and bookings belong to the date, not to either.
  const cityName = (id: string | null) => g.cities.find((c) => c.id === id)?.name ?? null;
  const dates = [...new Set(g.days.flatMap((d) => (d.date && d.date >= today ? [d.date] : [])))].sort().slice(0, 3);
  const upcomingDays = dates.map((date) => {
    const rows = g.days.filter((d) => d.date === date).sort((a, b) => (g.countries.findIndex((c) => c.id === a.trip_country_id) - g.countries.findIndex((c) => c.id === b.trip_country_id)) || a.day_number - b.day_number);
    const names = rows.map((d) => d.title ?? cityName(d.city_id));
    return {
      date,
      href: `/itinerary?country=${rows[0]!.trip_country_id}&day=${rows[0]!.id}`,
      flags: [...new Set(rows.map((d) => g.countries.find((c) => c.id === d.trip_country_id)?.flag ?? ""))].join(""),
      title: [...new Set(names.filter(Boolean))].join(" → ") || tx("trips.countdown.day", { day: rows[0]!.day_number }),
      entries: dayTimeline({ date, days: g.days, stops: g.items, bookings: g.bookings, cityName }),
    };
  });

  const memories = g.memories.slice(0, 3);
  const strip = memories.length ? null : await loadPhotoStrip(supabase, statData.rows, statData.photos, scope.tripIds);

  const route = routesForTrips(scope.tripIds, g.countries, g.cities, scope.settings);
  const next = nextDestination(route.stops, g.days, today);
  // The country the next facts are about: where I'm going, or the next stop when that is home.
  const factsCode = next && !isHomeCity(next.stop) ? next.stop.countryCode : null;
  const localCode = factsCode ?? nextStop?.code ?? null;
  const localCurrency = localCode ? destinationCurrency(localCode) : null;
  const [rates, override] = await Promise.all([
    localCurrency && (factsCode || localCurrency !== scope.baseCurrency) ? getLiveRates(HOME_CITY.currency) : null,
    factsCode ? supabase.from("country_info_overrides").select("*").eq("country_code", factsCode).maybeSingle().then((r) => r.data) : null,
  ]);
  const destination: NextDestinationData | null = next
    ? {
        name: next.stop.name,
        tz: next.stop.tz,
        arrive: next.arrive,
        isHome: isHomeCity(next.stop),
        facts: factsCode ? goodToKnow({ code: factsCode, date: next.arrive, lat: next.stop.lat, lng: next.stop.lng, tz: next.stop.tz, override, rates }) : null,
        weather:
          next.stop.lat != null && next.stop.lng != null
            ? {
                name: next.stop.name,
                lat: next.stop.lat,
                lng: next.stop.lng,
                arrive: next.arrive,
                depart: next.stop.depart,
                forecastDue: (daysUntil(next.arrive) ?? 99) <= 14,
                focusDate: next.arrive,
              }
            : null,
      }
    : null;
  // The trip that readiness, the countdown and quick expenses are about, even when "All trips" is selected.
  const trip = scope.activeTrip ?? scope.trips.find((t) => t.id === nextStop?.trip_id) ?? pickDefaultTrip(scope.trips);
  const span = trip ? tripDates(trip, g.countries) : { departure: null, end: null };
  const own = (row: { trip_id: string }) => row.trip_id === trip?.id;
  const tripCountries = g.countries.filter(own);
  const tripCountryIds = new Set(tripCountries.map((c) => c.id));
  const tripDays = g.days.filter((d) => tripCountryIds.has(d.trip_country_id));
  const tripDayIds = new Set(tripDays.map((d) => d.id));
  const tripBookings = g.bookings.filter(own);
  const tripPacking = g.packing.filter(own);
  const tripExpenses = g.expenses.filter(own);
  // Undefined until 011_dashboard.sql adds the column.
  const tasksDone = trip?.countdown_done ?? [];
  const over = Boolean(span.end && span.end < today) || trip?.status === "completed";
  const tripStops = g.items.filter((i) => tripDayIds.has(i.day_id));
  const tripCities = g.cities.filter((c) => tripCountryIds.has(c.trip_country_id));
  const legsOfTrip = tripLegs({ countries: tripCountries, cities: tripCities, days: tripDays, items: tripStops, bookings: tripBookings, home: homeOf(scope.settings) });
  // The same scopes as the Budget page: cross-border legs count as "Getting there & back", not a country.
  const tripBudget = trip
    ? summarizeBudget(tripExpenses, [trip], tripCountries, {
        today,
        transitCap: (trip as { transit_cap?: number | null }).transit_cap ?? undefined,
        ctx: {
          places: placesOf(tripCities, tripCountries, homeOf(scope.settings).name),
          crossingLabels: crossingLegs(legsOfTrip).map(legLabel),
          bookings: tripBookings.map((b) => ({ id: b.id, from_label: b.from_label, to_label: b.to_label, from_city: b.from_city ?? null })),
        },
      })
    : null;
  // The same figure as the trip's own page and its card.
  const prep =
    trip && !over
      ? tripProgress({
          today,
          trip,
          countries: tripCountries,
          cities: tripCities,
          days: tripDays,
          expenses: tripExpenses,
          bookings: tripBookings,
          packing: tripPacking,
          documents: g.documents,
          legs: legsOfTrip,
          slotData: { documents: g.documents, bookings: tripBookings, entries: g.entries },
        }).percent
      : null;
  const budgetExtras = {
    // The home rate table also gives base → local: both are priced against the same home unit.
    local: localCurrency && localCurrency !== scope.baseCurrency ? { code: localCurrency, rate: rates?.[localCurrency] && rates[scope.baseCurrency] ? rates[localCurrency]! / rates[scope.baseCurrency]! : null } : null,
    daily: tripBudget ? dailyBudget(tripBudget.totalBudget, tripExpenses, daysBetween(span.departure, span.end)) : null,
    quick: trip ? { tripId: trip.id, tripCountryId: tripCountries.find((c) => c.display === "ongoing")?.id ?? null, title: trip.title } : null,
    tripLabel: scope.activeTrip ? null : (trip?.title ?? null),
    today: (() => {
      const allowance = tripBudget ? todayAllowance(tripExpenses, tripBudget.totalBudget, tripBudget.span, today) : null;
      if (!allowance) return null;
      const items = tripExpenses.filter((e) => e.kind === "actual" && e.date === today && !(e as { cancelled_at?: string | null }).cancelled_at).map((e) => ({ id: e.id, title: e.title, category: e.category, amount_base: Number(e.amount_base) }));
      return { allowance, items };
    })(),
  };
  const checks =
    trip && tripBudget
      ? tripChecks({ today, trip, departure: span.departure, end: span.end, documents: g.documents, bookings: tripBookings, days: tripDays, stops: tripStops, cities: tripCities, packing: tripPacking, budget: { total: tripBudget.totalBudget, planned: tripBudget.planned }, currency: scope.baseCurrency, cityName, legCosts: tripLegCosts(legsOfTrip, tripExpenses, tripBookings, scope.baseCurrency, stopLegPrices(g.countries)) })
      : [];

  // Heads-up about money: "Getting there & back" over its cap, category limits passed, and cash still to get.
  if (trip && tripBudget && !over) {
    const toGo = span.departure ? daysUntil(span.departure) : null;
    let plan = null;
    if (toGo != null && toGo >= 0 && toGo <= CASH_ALERT_DAYS) {
      const [currencies, baseRates] = await Promise.all([tripCurrencies(supabase, tripCountries), getRates(scope.baseCurrency)]);
      const tripCash = await loadCash(supabase, scope.baseCurrency, { tripId: trip.id, currencies });
      const balances: Record<string, number> = {};
      for (const w of tripCash.wallets) balances[w.currency] = (balances[w.currency] ?? 0) + w.balance;
      const margin = Number((scope.settings as { exchange_margin?: number } | null)?.exchange_margin ?? 3);
      plan = cashPlan(cashNeeds(tripExpenses, { noCardCountries: noCardCountries(currencies), rates: baseRates, baseCurrency: scope.baseCurrency }), balances, { rates: baseRates, baseCurrency: scope.baseCurrency, marginPct: margin, bringIn: currencies.bring.length ? currencies.bring : undefined });
    }
    checks.push(
      ...budgetAlerts({
        scopes: tripBudget.scopes,
        limits: categoryLimitRows(categoryTotals(tripExpenses), parseCategoryLimits((trip as { category_limits?: unknown }).category_limits)),
        cash: plan,
        daysToDeparture: toGo,
        tripOver: over,
        currency: scope.baseCurrency,
      }),
    );
  }

  // Heads-up: the "Required for this trip" slots still empty, and insurance that leaves days uncovered.
  if (trip && !over) {
    const slots = tripDocumentSlots({ trip, countries: tripCountries, documents: g.documents, passport: latestPassport(g.documents), bookings: tripBookings, entries: g.entries, legs: legsOfTrip });
    const missing = tripCountries.flatMap((c) => (slots[c.id] ?? []).filter((x) => !x.done).map((x) => ({ ...x, countryId: c.id })));
    if (missing.length) {
      checks.push({
        id: `docs-missing-${trip.id}`,
        level: "warning",
        kind: "document",
        title: missing.length === 1 ? tx("dashboard.alerts.docsMissingOne", { trip: trip.title, document: missing[0]!.label }) : tx("pages.root.requiredDocumentsMissing", { missingCount: missing.length, title: trip.title }),
        detail: [...new Set(missing.map((x) => x.label.replace(/:.*$/, "")))].slice(0, 4).join(", "),
        href: countryTabHref(missing[0]!.countryId, "documents"),
        action: tx("dashboard.alerts.openDocuments"),
      });
    }
    const gap = Object.values(slots).flat().find((x) => x.key === "insurance" && x.warning);
    if (gap) checks.push({ id: `insurance-gap-${trip.id}`, level: "warning", kind: "insurance", title: tx("dashboard.alerts.insuranceGap", { trip: trip.title }), detail: gap.doc?.title ?? tx("countries.documentsTab.slotInsurance"), href: gap.doc ? `/documents?open=${gap.doc.id}` : "/documents", action: tx("dashboard.alerts.openDocument") });
  }

  // Bookings: payments due, free cancellation ending, online check-in open. Trips that are not over only.
  const liveTripIds = new Set(g.trips.filter((t) => t.status !== "completed" && !(t.end_date && t.end_date < today)).map((t) => t.id));
  const bookingCtx = placeContext({ countries: g.countries, cities: g.cities, days: g.days, settings: scope.settings });
  const cityNameOf = new Map(g.cities.map((c) => [c.id, c.name]));
  const alertBookings: AlertBooking[] = g.bookings
    .filter((b) => liveTripIds.has(b.trip_id))
    .map((b) => ({ booking: b, zones: zonesOf(b, bookingCtx), city: b.city_id ? (cityNameOf.get(b.city_id) ?? null) : null }));
  const now = new Date();
  const prefs = readPrefs((scope.settings as { prefs?: unknown } | null)?.prefs);
  checks.push(...bookingAlerts(alertBookings, now, today, { payment: prefs.notify.payment_due.lead, cancel: prefs.notify.free_cancel.lead }));
  const checkIns = upcomingCheckIns(alertBookings, now);
  // Today's jet lag step (Settings → Notifications → Jet lag plan), from the flights of trips that are not over.
  const flightZones = new Map(alertBookings.map((a) => [a.booking.id, a.zones]));
  const tripOfBooking = new Map(alertBookings.map((a) => [a.booking.id, a.booking.trip_id]));
  const jetlagNote = jetLagReminder(plansFor(flightLegs(alertBookings.map((a) => a.booking), (b) => flightZones.get(b.id) ?? null), prefs.sleep), now, (id) => tripOfBooking.get(id) ?? null);
  // Browser notifications for packing (same opt-in as check-in): the same reminders Heads-up shows.
  const packingNotes =
    trip && !over && span.departure ? packingReminders({ tripId: trip.id, left: daysBetween(today, span.departure) - 1, items: tripPacking }) : [];

  // Planned places whose last day has passed, newest first: "Did you visit it?".
  const dayOfId = new Map(g.days.map((d) => [d.id, d]));
  const daysByPlace = new Map<string, PlaceDayRef[]>();
  for (const i of g.items) {
    const d = i.place_id ? dayOfId.get(i.day_id) : null;
    if (i.place_id && d) daysByPlace.set(i.place_id, [...(daysByPlace.get(i.place_id) ?? []), { itemId: i.id, dayId: d.id, tripCountryId: d.trip_country_id, dayNumber: d.day_number, date: d.date, startTime: i.start_time }]);
  }
  const visitChecks = g.places
    .flatMap((p) => {
      const day = visitCheck(p.status, daysByPlace.get(p.id) ?? [], today);
      return day ? [{ place: { id: p.id, name: p.name }, day: { dayId: day.dayId, dayNumber: day.dayNumber, date: day.date } }] : [];
    })
    .sort((a, b) => (b.day.date ?? "").localeCompare(a.day.date ?? ""))
    .slice(0, 4);

  // Tickets still to book, and must-see places not on a day, in trips that are not over.
  const openTripIds = new Set(g.trips.filter((t) => t.status !== "completed" && !(t.end_date && t.end_date < today)).map((t) => t.id));
  const tripOfCity = new Map(g.cities.map((c) => [c.id, g.countries.find((k) => k.id === c.trip_country_id)?.trip_id ?? null]));
  const livePlaces = g.places.filter((p) => openTripIds.has(tripOfCity.get(p.city_id) ?? ""));
  const scheduledPlaceIds = new Set(daysByPlace.keys());
  const placeAlerts = [
    ...ticketAlerts(livePlaces, (id) => (daysByPlace.get(id) ?? []).map((d) => ({ dayNumber: d.dayNumber, date: d.date })), today),
    ...mustSeeAlerts(livePlaces, scheduledPlaceIds),
  ];

  // Public holidays on days with plans (7 days ahead), and inspiration still to review for trips within 30 days.
  // Both tables come from 031_inspiration_events.sql: before it runs (or on any error) these lines are just absent.
  const [holidayRows, inspirationRows, pendingRows] = await Promise.all([
    supabase.from("events").select("id, category, status, start_date, country_code, trip_id, title").eq("category", "holiday").gte("start_date", today).lte("start_date", shiftIso(today, HOLIDAY_LEAD_DAYS)),
    supabase.from("inspiration_items").select("id, trip_id").not("trip_id", "is", null).neq("status", "archived"),
    supabase.from("inspiration_suggestions").select("item_id").eq("status", "pending"),
  ]);
  const tripOfDay = new Map(g.countries.map((c) => [c.id, c.trip_id]));
  const plannedDates = new Set(g.days.filter((d) => d.date && g.items.some((i) => i.day_id === d.id)).map((d) => `${tripOfDay.get(d.trip_country_id)}:${d.date}`));
  const pendingItems = new Set((pendingRows.data ?? []).map((r) => r.item_id));
  const pendingByTrip = new Map<string, number>();
  for (const i of inspirationRows.data ?? []) if (i.trip_id && pendingItems.has(i.id)) pendingByTrip.set(i.trip_id, (pendingByTrip.get(i.trip_id) ?? 0) + 1);
  const eventAlerts = [
    ...holidayAlerts((holidayRows.data ?? []).map((e) => ({ id: e.id, category: e.category as "holiday", status: e.status as "suggested", startDate: e.start_date, countryCode: e.country_code, tripId: e.trip_id, title: e.title })), plannedDates, today),
    ...inspirationAlerts(pendingByTrip, scope.trips, today),
  ];

  return (
    <Dashboard
      visitChecks={visitChecks}
      destination={destination}
      today={lang?.today ?? todayDate}
      languages={(lang?.languages ?? []).map((l) => ({ code: l.code, name: l.name, learned: l.learned, phraseCount: l.phraseCount, dueToday: l.dueToday, newAvailable: l.newAvailable, minutesToday: l.minutesToday, goal: l.goal, goalMinutes: l.goal_minutes ?? lang!.settings.goal_minutes }))}
      displayName={scope.settings?.display_name ?? ""}
      baseCurrency={scope.baseCurrency}
      activeTrip={scope.activeTrip}
      hasTrips={scope.trips.length > 0}
      nextStop={nextStop}
      nextStopCityCount={nextStop ? g.cities.filter((c) => c.trip_country_id === nextStop.id).length : 0}
      nextStopToTry={nextStop ? dishRows.rows.filter((d) => d.status === "to_try" && d.country_code === nextStop.code).length : 0}
      stats={{
        trip: scope.activeTrip ? computeStats(statData.rows, [scope.activeTrip.id]) : null,
        // Dream trips (someday, not planned) stay out of the totals, as on the map.
        all: computeStats(statData.rows, scope.trips.filter((t) => !isDreamTrip(t) && !t.is_sample).map((t) => t.id)),
      }}
      budget={summarizeBudget(g.expenses, g.trips, g.countries)}
      cash={cash.wallets.length ? { onHand: cash.cashOnHand, fees: cash.feesPaid } : null}
      map={{ states: map.states, routes: map.routes, cities: map.cities }}
      upcomingDays={upcomingDays}
      memories={memories}
      strip={strip}
      onThisDay={prefs.notify.on_this_day.headsUp ? onThisDay : []}
      promptDays={promptDays}
      recap={recapEntry(today, recapYears)}
      setup={{ missingHome: !scope.settings?.home_city, missingPassport: !scope.settings?.passport_country }}
      closing={left ? { country: { id: left.id, name: left.name, flag: left.flag, arrive_date: left.arrive_date, depart_date: left.depart_date }, places: leftPlaces.map((p) => ({ name: p.name, status: p.status, city_name: p.city_name })), hotels: hotelNames(g.bookings.filter((b) => b.trip_country_id === left.id), leftPlaces) } : null}
      prep={prep}
      budgetExtras={budgetExtras}
      countdown={trip && !over && span.departure ? { tripId: trip.id, departure: span.departure, today, done: tasksDone } : null}
      coldCheck={destination && !destination.isHome ? destination.weather : null}
      checkIns={checkIns}
      packingReminders={packingNotes}
      jetlagReminder={jetlagNote}
      expiries={expiringDocuments(g.documents, today)
        .filter((d) => d.daysLeft >= 0)
        .map((d) => ({ id: d.id, name: d.sensitive ? DOCUMENT_TYPE_META[normalizeDocumentType(d.type)].label : d.title, expiry: d.expiry_date! }))}
      notify={{ notify: prefs.notify, quiet: prefs.quiet, zone: destination && !destination.isHome && destination.tz ? destination.tz : (scope.settings?.home_timezone ?? null), memoryPromptTime: prefs.notify.memory_prompt.on ? prefs.planning.memoryPromptTime : null }}
      alerts={applyHeadsUpPrefs([...checks, ...placeAlerts, ...eventAlerts, ...buildAlerts({
        documents: g.documents,
        trips: g.trips,
        countries: g.countries,
        expenses: g.expenses,
        entries: entryOverview(g.countries, g.entries, { today, passportExpiry: latestPassportExpiry(g.documents), passportCountry: scope.settings?.passport_country, dreamTripIds: new Set(g.trips.filter(isDreamTrip).map((t) => t.id)) }),
        legs: route.legs,
        baseCurrency: scope.baseCurrency,
      })], prefs, { lastBackupAt: (scope.settings as { last_backup_at?: string | null } | null)?.last_backup_at, today })}
    />
  );
}
