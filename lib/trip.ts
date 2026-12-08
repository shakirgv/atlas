import { todayIso } from "@/lib/dates";

/** Days on the road: elapsed days of trips that started (until today or end). */
export function daysOnTheRoad(countries: { arrive_date: string | null; depart_date: string | null; status: string }[]) {
  const today = todayIso();
  const seen = new Set<string>();
  for (const c of countries) {
    if (!c.arrive_date) continue;
    if (c.arrive_date > today) continue;
    const end = c.depart_date && c.depart_date < today ? c.depart_date : today;
    const s = new Date(`${c.arrive_date}T00:00:00`);
    const e = new Date(`${end}T00:00:00`);
    for (let d = s; d <= e; d.setDate(d.getDate() + 1)) seen.add(d.toISOString().slice(0, 10));
  }
  return seen.size;
}
