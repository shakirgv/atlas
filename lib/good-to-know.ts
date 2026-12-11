import { tr } from "@/lib/i18n";
import { getTimes } from "suncalc";
import { primaryCurrency } from "@/lib/countries";
import { countryFacts, type Phrase } from "@/lib/country-facts";
import { mergeCountryInfo, type InfoOverride } from "@/lib/country-info";
import { HOME_CITY } from "@/lib/next-destination";
import { formatLocalTime, isValidTimeZone, offsetMinutesAt } from "@/lib/timezones";

export type GoodToKnow = {
  /** `rate` is how many of the destination's currency one home unit buys; null when it couldn't be fetched. */
  money: { home: string; code: string; rate: number | null } | null;
  plugs: string[];
  voltage: string | null;
  language: string | null;
  phrases: Phrase[];
  emergency: { label: string; number: string }[];
  sun: { sunrise: string; sunset: string; date: string } | null;
};

export const destinationCurrency = (code: string) => countryFacts(code).currency ?? primaryCurrency(code);

/** Sunrise and sunset on a date, in the place's own time. Null where the sun doesn't rise or set that day. */
export function sunTimes(date: string, lat: number, lng: number, tz: string | null) {
  if (!isValidTimeZone(tz)) return null;
  const noonUtc = new Date(`${date}T12:00:00Z`);
  const offset = offsetMinutesAt(tz, noonUtc);
  const { sunrise, sunset } = getTimes(new Date(noonUtc.getTime() - offset * 60_000), lat, lng, 0, offset);
  return sunrise && sunset ? { sunrise: formatLocalTime(tz, sunrise), sunset: formatLocalTime(tz, sunset) } : null;
}

export function goodToKnow({
  code,
  date,
  lat,
  lng,
  tz,
  override,
  rates,
}: {
  code: string;
  date: string;
  lat: number | null;
  lng: number | null;
  tz: string | null;
  override: InfoOverride;
  /** Rates based on the home currency. */
  rates: Record<string, number> | null;
}): GoodToKnow {
  const facts = countryFacts(code);
  const info = mergeCountryInfo(code, override);
  // My own edit, then the dashboard config, then the bundled baseline.
  const pick = <T,>(merged: { value: T | null; edited: boolean }, fact: T | undefined) => (merged.edited ? merged.value : (fact ?? merged.value));
  const emergency = (
    [
      [tr("enums.emergency.all"), pick(info.emergency_general, facts.emergency?.general)],
      [tr("enums.emergency.police"), pick(info.emergency_police, facts.emergency?.police)],
      [tr("enums.emergency.ambulance"), pick(info.emergency_ambulance, facts.emergency?.ambulance)],
      [tr("enums.emergency.fire"), pick(info.emergency_fire, facts.emergency?.fire)],
    ] as const
  ).flatMap(([label, number]) => (number ? [{ label, number }] : []));
  const currency = destinationCurrency(code);
  const sun = lat != null && lng != null ? sunTimes(date, lat, lng, tz) : null;
  return {
    money: currency && currency !== HOME_CITY.currency ? { home: HOME_CITY.currency, code: currency, rate: rates?.[currency] ?? null } : null,
    plugs: pick(info.plugs, facts.plugs) ?? [],
    voltage: pick(info.voltage, facts.voltage),
    language: facts.language ?? null,
    phrases: facts.phrases ?? [],
    emergency,
    sun: sun ? { ...sun, date } : null,
  };
}
