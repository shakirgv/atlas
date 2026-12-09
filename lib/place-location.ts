/**
 * Country and city choices in the Add / Edit place dialog.
 * Pure helpers, so the rules (what is preselected, what the city list holds, what search covers) are tested.
 */
type Country = { id: string; trip_id: string; name: string; arrive_date: string | null; depart_date: string | null };
type City = { id: string; trip_country_id: string; name: string; lat: number | null; lng: number | null };

/** The countries the dialog lists: those of the trip in view (every trip under "All trips"), in route order. */
export function dialogCountries<C extends Country>(countries: C[], activeTripId: string | null, isAll: boolean): C[] {
  return isAll || !activeTripId ? countries : countries.filter((c) => c.trip_id === activeTripId);
}

/** The country being visited on `today`, else the next one coming up, else the first of the route. */
export function currentOrNextCountry<C extends Country>(countries: C[], today: string): C | null {
  if (!countries.length) return null;
  const now = countries.find((c) => c.arrive_date && c.arrive_date <= today && today <= (c.depart_date ?? c.arrive_date));
  if (now) return now;
  const upcoming = countries.filter((c) => c.arrive_date && c.arrive_date > today).sort((a, b) => a.arrive_date!.localeCompare(b.arrive_date!))[0];
  return upcoming ?? countries[0]!;
}

export const citiesOf = <T extends City>(cities: T[], countryId: string): T[] => (countryId ? cities.filter((c) => c.trip_country_id === countryId) : []);

/**
 * Where the dialog starts. The place being edited wins, then a city (its country follows), then a country,
 * then the trip's current or next country with no city.
 */
export function initialLocation(args: {
  placeCityId?: string | null;
  cityId?: string | null;
  tripCountryId?: string | null;
  countries: Country[];
  cities: City[];
  today: string;
}): { countryId: string; cityId: string } {
  const { countries, cities } = args;
  const byCity = (id?: string | null) => cities.find((c) => c.id === id);
  const fromCity = byCity(args.placeCityId) ?? byCity(args.cityId);
  if (fromCity) return { countryId: fromCity.trip_country_id, cityId: fromCity.id };
  const asked = args.tripCountryId && countries.some((c) => c.id === args.tripCountryId) ? args.tripCountryId : null;
  const countryId = asked ?? currentOrNextCountry(countries, args.today)?.id ?? "";
  return { countryId, cityId: citiesOf(cities, countryId).length === 1 ? citiesOf(cities, countryId)[0]!.id : "" };
}

/** The city after the country changed: kept when it belongs to the new country, the only city when there is one, else empty. */
export function cityAfterCountryChange(cityId: string, countryId: string, cities: City[]): string {
  const own = citiesOf(cities, countryId);
  if (own.some((c) => c.id === cityId)) return cityId;
  return own.length === 1 ? own[0]!.id : "";
}

const hasCoords = <T extends { lat: number | null; lng: number | null }>(c: T): c is T & { lat: number; lng: number } => c.lat != null && c.lng != null;

/** Points the search and the pin map center on: the city, or the cities of the country when none is chosen. */
export function locationPoints(cities: City[], countryId: string, cityId: string): { lat: number; lng: number }[] {
  const city = cities.find((c) => c.id === cityId);
  if (city) return hasCoords(city) ? [{ lat: city.lat, lng: city.lng }] : [];
  return citiesOf(cities, countryId).filter(hasCoords).map((c) => ({ lat: c.lat, lng: c.lng }));
}

/** The middle of those points, to bias a search toward. */
export function centroid(points: { lat: number; lng: number }[]): { lat: number; lng: number } | null {
  if (!points.length) return null;
  const sum = points.reduce((s, p) => ({ lat: s.lat + p.lat, lng: s.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}
