import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";
import { exifDate } from "@/lib/memory-checks";
import type { PromptDay } from "@/lib/memory-prompt";
import { placeOnDate } from "@/lib/stay";
import { shiftIso, todayIso } from "@/lib/dates";

type TripLite = { id: string; start_date: string | null; end_date: string | null; archived_at?: string | null };

/**
 * Trip days around today (yesterday to tomorrow in UTC, so every time zone's "today" is covered) for the
 * daily "How was Day 3?" prompt. The browser decides which one, if any, has reached 19:00. Never throws:
 * without data, or before migration 025, it just returns fewer days.
 */
export async function loadPromptDays(supabase: ServerSupabase, trips: TripLite[]): Promise<PromptDay[]> {
  try {
    const today = todayIso();
    const dates = [shiftIso(today, -1), today, shiftIso(today, 1)];
    const live = trips.filter((t) => !t.archived_at && t.start_date && t.end_date && t.start_date <= dates[2]! && t.end_date >= dates[0]!);
    if (!live.length) return [];
    const tripIds = live.map((t) => t.id);
    const { data: tcs } = await supabase.from("trip_countries").select("id, trip_id, arrive_date, depart_date, order_index").in("trip_id", tripIds);
    const countries = tcs ?? [];
    const countryIds = countries.map((c) => c.id);
    if (!countryIds.length) return [];
    const [{ data: cities }, { data: days }, { data: memories }, skips] = await Promise.all([
      supabase.from("cities").select("id, name, trip_country_id, arrive_date, depart_date, timezone").in("trip_country_id", countryIds),
      supabase.from("itinerary_days").select("id, trip_country_id, city_id, date, title").in("trip_country_id", countryIds).in("date", dates),
      supabase.from("memories").select("trip_id, date").in("trip_id", tripIds).in("date", dates),
      supabase.from("memory_prompt_skips").select("trip_id, date").in("trip_id", tripIds).in("date", dates),
    ]);
    const dayIds = (days ?? []).map((d) => d.id);
    const { data: items } = dayIds.length ? await supabase.from("itinerary_items").select("day_id, title, place_id, done, order_index").in("day_id", dayIds).order("order_index") : { data: [] };
    const placeIds = [...new Set((items ?? []).map((i) => i.place_id).filter((x): x is string => Boolean(x)))];
    const { data: places } = placeIds.length ? await supabase.from("places").select("id, name").in("id", placeIds) : { data: [] };
    const placeName = new Map((places ?? []).map((p) => [p.id, p.name]));
    // Trip photos (not receipts) taken on these days, to attach when I click Write.
    const { data: photos } = await supabase
      .from("photos")
      .select("id, taken_at, entity_type, entity_id, memory_id")
      .in("entity_type", ["trip", "country", "city", "place"])
      .gte("taken_at", `${dates[0]}T00:00:00Z`)
      .lte("taken_at", `${dates[2]}T23:59:59Z`)
      .is("memory_id", null)
      .limit(200);
    const cityRows = cities ?? [];
    const out: PromptDay[] = [];
    for (const trip of live) {
      for (const date of dates) {
        const where = placeOnDate(date, trip.id, countries, cityRows);
        if (where.day === null) continue;
        const best = where.best;
        const city = cityRows.find((c) => c.id === best?.cityId);
        const day = (days ?? []).find((d) => d.date === date && (d.city_id === city?.id || !city)) ?? (days ?? []).find((d) => d.date === date && countries.some((c) => c.id === d.trip_country_id && c.trip_id === trip.id));
        const stops = (items ?? []).filter((i) => i.day_id === day?.id);
        const names = stops.map((i) => ({ name: (i.place_id ? placeName.get(i.place_id) : null) ?? i.title, done: i.done }));
        names.sort((a, b) => Number(b.done) - Number(a.done));
        const tripCityIds = new Set(cityRows.filter((c) => countries.some((x) => x.id === c.trip_country_id && x.trip_id === trip.id)).map((c) => c.id));
        const tripCountryIds = new Set(countries.filter((c) => c.trip_id === trip.id).map((c) => c.id));
        const photoIds = (photos ?? [])
          .filter((p) => exifDate(p.taken_at) === date && (p.entity_type === "trip" ? p.entity_id === trip.id : p.entity_type === "country" ? tripCountryIds.has(p.entity_id) : p.entity_type === "city" ? tripCityIds.has(p.entity_id) : true))
          .map((p) => p.id);
        out.push({
          tripId: trip.id,
          date,
          dayNumber: where.day,
          dayId: day?.id ?? null,
          countryId: best?.countryId ?? null,
          cityId: city?.id ?? null,
          cityName: city?.name ?? null,
          tz: city?.timezone ?? null,
          dayTitle: day?.title?.trim() || null,
          places: names.filter((n, i) => names.findIndex((x) => x.name === n.name) === i).slice(0, 20),
          photoIds,
          hasMemory: (memories ?? []).some((m) => m.trip_id === trip.id && m.date === date),
          skipped: (skips.data ?? []).some((s) => s.trip_id === trip.id && s.date === date),
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}
