import { COUNTRIES, countryAnchor } from "@/lib/countries";
import { shiftIso } from "@/lib/dates";
import type { Graph } from "@/lib/data";
import { regionOf, REGIONS } from "@/lib/route-view";
import type { Booking, CountryOption, Trip } from "@/lib/types";
import { compareText } from "@/lib/format";

/** Development-only rows: a small trip and a very large one. */

const base = { user_id: "u", created_at: "2026-10-01T00:00:00Z", cover_path: null, cover_url: null, notes: null };

export const SMALL: Trip = { ...base, id: "00000000-0000-4000-8000-000000000001", title: "Russia Winter 2027", description: "Snow, museums and night trains.", start_date: "2027-02-11", end_date: "2027-02-20", status: "planning", total_budget: 3500, archived_at: null, is_sample: false } as unknown as Trip;
export const WORLD: Trip = { ...base, id: "00000000-0000-4000-8000-000000000002", title: "World Tour 2037", description: "Every country, one long road.", start_date: "2037-01-01", end_date: shiftIso("2037-01-01", 2349), status: "planning", total_budget: 1_000_000, archived_at: null, is_sample: false } as unknown as Trip;

type Spec = { code: string; cities: { name: string; lat: number; lng: number }[]; arrive: string; depart: string };

const smallSpec: Spec[] = [
  {
    code: "RU",
    arrive: "2027-02-11",
    depart: "2027-02-20",
    cities: [
      { name: "Moscow", lat: 55.7558, lng: 37.6173 },
      { name: "St. Petersburg", lat: 59.9343, lng: 30.3351 },
      { name: "Kazan", lat: 55.7961, lng: 49.1064 },
    ],
  },
];

function worldSpec(): Spec[] {
  const list = [...COUNTRIES].sort((a, b) => REGIONS.indexOf(regionOf(a.cca2)) - REGIONS.indexOf(regionOf(b.cca2)) || compareText(a.name, b.name)).slice(0, 250);
  return list.map((c, i) => {
    const [lat, lng] = countryAnchor(c.cca2) ?? [0, 0];
    const count = i < 141 ? 3 : 2;
    return {
      code: c.cca2,
      arrive: shiftIso("2037-01-01", Math.floor((i * 2349) / list.length)),
      depart: shiftIso("2037-01-01", Math.floor(((i + 1) * 2349) / list.length)),
      cities: Array.from({ length: count }, (_, x) => ({ name: x === 0 ? (c.capital[0] ?? `${c.name} City`) : `${c.name} Town ${x}`, lat: lat + x * 0.3, lng: lng + x * 0.3 })),
    };
  });
}

export function graphFor(trip: Trip): Graph {
  const spec = trip.id === SMALL.id ? smallSpec : worldSpec();
  const g: Graph = { trips: [{ ...trip, cover_url: null }], countries: [], cities: [], places: [], days: [], items: [], expenses: [], memories: [], documents: [], bookings: [], packing: [], entries: [], receipts: {} };
  let dayNumber = 0;
  spec.forEach((s, i) => {
    const info = COUNTRIES.find((c) => c.cca2 === s.code)!;
    const countryId = `${trip.id}-co${i}`;
    g.countries.push({ ...base, id: countryId, trip_id: trip.id, trip_title: trip.title, country_code: s.code, code: s.code, name: info.name, flag: info.flag, region: info.region, order_index: i, arrive_date: s.arrive, depart_date: s.depart, status: "planned", display: "planned", budget: null } as unknown as Graph["countries"][number]);
    const length = Math.max(1, s.cities.length);
    const nights = Math.max(0, Math.round((Date.parse(s.depart) - Date.parse(s.arrive)) / 86_400_000));
    s.cities.forEach((c, x) => {
      const cityId = `${countryId}-ci${x}`;
      const arrive = shiftIso(s.arrive, Math.floor((x * nights) / length));
      const depart = shiftIso(s.arrive, Math.floor(((x + 1) * nights) / length));
      g.cities.push({ ...base, ...c, id: cityId, trip_country_id: countryId, country_code: s.code, country_name: info.name, flag: info.flag, order_index: x, arrive_date: arrive, depart_date: depart, timezone: null, transport_mode: x ? "train" : "flight", transport_note: null, status: "planned", display: "planned" } as unknown as Graph["cities"][number]);
      if (i < 12) {
        const dayId = `${cityId}-d`;
        g.days.push({ ...base, id: dayId, trip_country_id: countryId, city_id: cityId, day_number: ++dayNumber, date: arrive, title: `Exploring ${c.name}` } as unknown as Graph["days"][number]);
        g.items.push({ ...base, id: `${dayId}-i1`, day_id: dayId, title: "Old town walk", type: "activity", start_time: "10:00:00", end_time: null, done: false, order_index: 0, place_id: null } as unknown as Graph["items"][number]);
        g.items.push({ ...base, id: `${dayId}-i2`, day_id: dayId, title: "Dinner by the river", type: "food", start_time: "19:30:00", end_time: null, done: false, order_index: 1, place_id: null } as unknown as Graph["items"][number]);
      }
    });
  });

  const booking = (id: string, patch: Partial<Booking>) =>
    ({ ...base, id: `${trip.id}-${id}`, trip_id: trip.id, trip_country_id: null, city_id: null, document_id: null, from_label: null, to_label: null, end_at: null, cost: 420, currency: "AZN", status: "booked", confirmation_no: "SECRET42", ...patch }) as unknown as Booking;
  const start = trip.start_date!;
  g.bookings = [
    booking("b1", { type: "flight", title: "J2 8001", from_label: "Baku", to_label: spec[0]!.cities[0]!.name, start_at: `${start}T09:10:00`, end_at: `${start}T11:40:00` }),
    booking("b2", { type: "hotel", title: "Hotel Central", start_at: `${start}T14:00:00`, end_at: `${shiftIso(start, 3)}T11:00:00` }),
  ];
  g.expenses = ["flights", "stay", "food"].map((category, i) => ({ ...base, id: `${trip.id}-e${i}`, trip_id: trip.id, category, kind: "planned", amount_base: 500 * (i + 1), amount: 500 * (i + 1), currency: "AZN", date: start }) as unknown as Graph["expenses"][number]);
  g.packing = ["Coat", "Boots", "Charger"].map((name, i) => ({ ...base, id: `${trip.id}-p${i}`, trip_id: trip.id, name, packed: i === 0 }) as unknown as Graph["packing"][number]);
  return g;
}

export const countryOptions = (g: Graph): CountryOption[] =>
  g.countries.map((c) => ({ id: c.id, trip_id: c.trip_id, country_code: c.code, name: c.name, flag: c.flag, order_index: c.order_index, arrive_date: c.arrive_date, depart_date: c.depart_date, status: c.status }) as CountryOption);
