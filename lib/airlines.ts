/**
 * Online check-in links for a few airlines, by IATA code or name. Links go to the airline's own site
 * (its check-in page moves often; the home page always has the check-in entry). `hours` is when online
 * check-in opens before departure. Unverified against the airlines' current rules: adjust here.
 * An airline not listed gets a web search for "<airline> online check-in".
 */
export type AirlineCheckIn = { code: string; name: string; aliases: string[]; url: string; hours: number };

export const AIRLINES: AirlineCheckIn[] = [
  { code: "J2", name: "AZAL", aliases: ["azal", "azerbaijan airlines"], url: "https://www.azal.az/en", hours: 24 },
  { code: "TK", name: "Turkish Airlines", aliases: ["turkish airlines", "thy", "turkish"], url: "https://www.turkishairlines.com/en-int/flights/manage-booking/", hours: 24 },
  { code: "SU", name: "Aeroflot", aliases: ["aeroflot"], url: "https://www.aeroflot.ru/ru-en", hours: 24 },
  { code: "PC", name: "Pegasus", aliases: ["pegasus", "flypgs"], url: "https://www.flypgs.com/en", hours: 24 },
  { code: "W6", name: "Wizz Air", aliases: ["wizz air", "wizzair", "wizz"], url: "https://wizzair.com/en-gb", hours: 24 },
  { code: "QR", name: "Qatar Airways", aliases: ["qatar airways", "qatar"], url: "https://www.qatarairways.com/en/manage-booking.html", hours: 24 },
  { code: "EK", name: "Emirates", aliases: ["emirates"], url: "https://www.emirates.com/english/manage-booking/online-check-in/", hours: 48 },
  { code: "FZ", name: "flydubai", aliases: ["flydubai", "fly dubai"], url: "https://www.flydubai.com/en/", hours: 24 },
];

/** Online check-in opens this long before departure when the airline isn't listed. */
export const DEFAULT_CHECKIN_HOURS = 24;

/** The airline a carrier name or flight number names ("AZAL", "J2 8015", "Turkish Airlines TK 335"). */
export function findAirline(carrier: string | null | undefined, number?: string | null): AirlineCheckIn | null {
  const text = ` ${(carrier ?? "").toLowerCase()} `;
  const byName = AIRLINES.find((a) => a.aliases.some((x) => text.includes(` ${x} `) || text.trim() === x));
  if (byName) return byName;
  const code = `${number ?? ""} ${carrier ?? ""}`.toUpperCase().match(/\b([A-Z0-9]{2})\s?\d{1,4}[A-Z]?\b/)?.[1];
  return code ? (AIRLINES.find((a) => a.code === code) ?? null) : null;
}

/** Where online check-in is: the airline's page, else a web search. */
export function checkInLink(carrier: string | null | undefined, number?: string | null): { url: string; known: boolean; hours: number } {
  const a = findAirline(carrier, number);
  if (a) return { url: a.url, known: true, hours: a.hours };
  const who = (carrier ?? number ?? "").trim() || "airline";
  return { url: `https://www.google.com/search?q=${encodeURIComponent(`${who} online check-in`)}`, known: false, hours: DEFAULT_CHECKIN_HOURS };
}
