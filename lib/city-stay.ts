/**
 * Checks on a city's new dates: inside the country stop it belongs to, and not on top of another city
 * of the same stop. Leaving one city and arriving in the next on the same day is a travel day, which is
 * allowed and labelled. Pure: server, browser and tests.
 */
export type CityRange = { id: string; name: string; arrive_date: string | null; depart_date: string | null };

export type CityStayIssues = {
  /** The dates are outside the country stop; the allowed range is given for the message. */
  outside: { start: string; end: string } | null;
  /** Real overlaps: more than a shared travel day. */
  overlaps: { name: string; start: string; end: string }[];
  /** One shared date with a neighbouring city. */
  travelDays: { name: string; date: string }[];
};

export function cityStayIssues(range: { start: string; end: string }, parent: { arrive: string | null; depart: string | null }, others: CityRange[]): CityStayIssues {
  const out: CityStayIssues = { outside: null, overlaps: [], travelDays: [] };
  if (!range.start || !range.end) return out;
  if (parent.arrive && parent.depart && (range.start < parent.arrive || range.end > parent.depart)) out.outside = { start: parent.arrive, end: parent.depart };
  for (const o of others) {
    if (!o.arrive_date || !o.depart_date) continue;
    const start = range.start > o.arrive_date ? range.start : o.arrive_date;
    const end = range.end < o.depart_date ? range.end : o.depart_date;
    if (start < end) out.overlaps.push({ name: o.name, start, end });
    else if (start === end && (range.end === o.arrive_date || range.start === o.depart_date)) out.travelDays.push({ name: o.name, date: start });
  }
  return out;
}
