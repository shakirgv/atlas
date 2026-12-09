import "server-only";
import { countryFlag, countryName } from "@/lib/countries";
import type { PlaceCtx } from "@/lib/booking-place";
import { HOME_CITY } from "@/lib/next-destination";
import { serverAirport } from "@/lib/server/airports";
import { tzForCoords } from "@/lib/server/tz-lookup";
import type { Settings } from "@/lib/types";

type CountryRow = { id: string; country_code: string; name?: string | null };
type CityRow = { id: string; trip_country_id: string; name: string; lat: number | null; lng: number | null; timezone?: string | null };
type DayRow = { date: string | null; city_id: string | null; trip_country_id: string };

/** Home's name and zone: Settings, else Baku. */
export function homeZone(settings: Pick<Settings, "home_city" | "home_timezone" | "home_lat" | "home_lng"> | null | undefined) {
  const name = settings?.home_city || HOME_CITY.name;
  const tz = settings?.home_timezone || tzForCoords(settings?.home_lat, settings?.home_lng) || (name === HOME_CITY.name ? HOME_CITY.tz : null);
  return { name, tz };
}

/** What booking-place needs, from rows a page or action already has. A city's zone comes from its pin when unset. */
export function placeContext({ countries, cities, days, settings }: { countries: CountryRow[]; cities: CityRow[]; days: DayRow[]; settings: Parameters<typeof homeZone>[0] }): PlaceCtx {
  return {
    countries: countries.map((c) => ({ id: c.id, code: c.country_code, name: c.name || countryName(c.country_code) || c.country_code, flag: countryFlag(c.country_code) ?? "" })),
    cities: cities.map((c) => ({ id: c.id, trip_country_id: c.trip_country_id, name: c.name, lat: c.lat, lng: c.lng, tz: c.timezone || tzForCoords(c.lat, c.lng) })),
    days,
    home: homeZone(settings),
    airport: serverAirport,
  };
}
