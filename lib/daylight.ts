/** Sunrise, sunset and day length, worked out on the device with suncalc. Pure: server, browser and tests. */
import { getPosition, getTimes } from "suncalc";

export type Daylight = {
  /** Minutes of daylight; 0 in polar night, 1440 in midnight sun. */
  minutes: number;
  /** UTC instants, null when the sun does not rise or set that day. */
  sunrise: Date | null;
  sunset: Date | null;
};

const valid = (d: Date | null | undefined) => (d && !Number.isNaN(d.getTime()) ? d : null);

/** Daylight on a calendar day (YYYY-MM-DD) at a point. */
export function daylight(lat: number, lng: number, isoDate: string): Daylight {
  // Local solar noon is near 12:00 UTC shifted by longitude, so the day asked for is the one computed.
  const noon = new Date(Date.parse(`${isoDate}T12:00:00Z`) - (lng / 15) * 3_600_000);
  const t = getTimes(noon, lat, lng);
  const sunrise = valid(t.sunrise);
  const sunset = valid(t.sunset);
  if (sunrise && sunset) return { minutes: Math.round((sunset.getTime() - sunrise.getTime()) / 60_000), sunrise, sunset };
  const up = getPosition(noon, lat, lng).altitude > 0;
  return { minutes: up ? 1440 : 0, sunrise: null, sunset: null };
}

/** "9 h 05 m". */
export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h} h ${String(m).padStart(2, "0")} m`;
}

/** The middle day of a stay, which stands for the whole stay. */
export function midStay(arrive: string | null, depart: string | null): string | null {
  const a = arrive ?? depart;
  const b = depart ?? arrive;
  if (!a || !b) return null;
  const start = Date.parse(`${a}T00:00:00Z`);
  const end = Date.parse(`${b}T00:00:00Z`);
  return new Date(start + Math.floor((end - start) / 86_400_000 / 2) * 86_400_000).toISOString().slice(0, 10);
}
