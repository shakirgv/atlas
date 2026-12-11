import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/trips/print-button";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/config";
import { daysBetween, fmtDate, fmtRange } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { bookingDate, dayTimeline, type TimelineBooking, type TimelineDay, type TimelineStop } from "@/lib/timeline";
import { gradientFor } from "@/lib/utils";

type Money = { total: number | null; planned: { category: string; amount: number }[]; currency: string };

export type TripPrintProps = {
  trip: { id: string; title: string; description: string | null; start_date: string | null; end_date: string | null };
  coverUrl: string | null;
  attribution: string | null;
  countries: { id: string; name: string; flag: string; arrive_date: string | null; depart_date: string | null }[];
  cities: { id: string; trip_country_id: string; name: string }[];
  days: (TimelineDay & { trip_country_id: string; title: string | null })[];
  items: TimelineStop[];
  bookings: (TimelineBooking & { cost: number | null; currency: string | null })[];
  /** Only when "include budget" was ticked; without it no price reaches the page. */
  money: Money | null;
};

const muted = "text-[#61656e]";

function groupBy<T>(rows: T[], key: (row: T) => string | null) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    if (k === null) continue;
    const list = map.get(k);
    if (list) list.push(row);
    else map.set(k, [row]);
  }
  return map;
}

/** The printable plan: cover, route, day by day, bookings. Paper is always white, whatever the theme. */
export function TripPrint({ trip, coverUrl, attribution, countries, cities, days, items, bookings, money }: TripPrintProps) {
  const t = useTranslations();
  const cityName = new Map(cities.map((c) => [c.id, c.name]));
  const citiesOf = groupBy(cities, (c) => c.trip_country_id);
  const countryById = new Map(countries.map((c) => [c.id, c]));
  const live = bookings.filter((b) => b.status !== "cancelled");

  // Only dates with something on them, so a trip of thousands of days prints what was planned.
  const daysByDate = groupBy(days, (d) => d.date);
  const itemsByDay = groupBy(items, (i) => i.day_id);
  const bookingsByDate = groupBy(
    live.flatMap((b) => [...new Set([bookingDate(b.start_at), bookingDate(b.end_at)])].flatMap((date) => (date ? [{ date, b }] : []))),
    (x) => x.date,
  );
  const dates = [...new Set([...daysByDate.keys(), ...bookingsByDate.keys()])].sort();
  const plan = dates
    .map((date) => {
      const own = daysByDate.get(date) ?? [];
      const entries = dayTimeline({
        date,
        days: own,
        stops: own.flatMap((d) => itemsByDay.get(d.id) ?? []),
        bookings: (bookingsByDate.get(date) ?? []).map((x) => x.b),
        cityName: (id) => (id ? (cityName.get(id) ?? null) : null),
      });
      const places = [...new Set(own.map((d) => (d.city_id && cityName.get(d.city_id)) || countryById.get(d.trip_country_id)?.name).filter(Boolean))];
      const title = own.map((d) => d.title).find(Boolean) ?? null;
      return { date, entries, places, title, number: trip.start_date && date >= trip.start_date ? daysBetween(trip.start_date, date) : null };
    })
    .filter((d) => d.entries.length || d.title);

  const bookingById = new Map(live.map((b) => [b.id, b]));
  const price = (amount: number | null, currency: string | null) => (money && amount != null ? formatMoney(amount, currency ?? money.currency) : null);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" asChild>
          <Link href={`/trips/${trip.id}`}>
            <ArrowLeft /> {t("trips.print.back")}
          </Link>
        </Button>
        <PrintButton />
      </div>

      <article className="rounded-[16px] bg-white p-6 text-[#15181E] shadow-card [print-color-adjust:exact] print:p-0 print:shadow-none sm:p-12">
        <header>
          <div className="h-56 overflow-hidden rounded-xl" style={{ background: gradientFor(trip.title) }}>
            {coverUrl ? <img src={coverUrl} alt="" className="size-full object-cover" /> : null}
          </div>
          {attribution ? <p className={`mt-1 text-right text-[10px] ${muted}`}>{attribution}</p> : null}
          <p className={`mt-5 text-xs uppercase tracking-[0.2em] ${muted}`}>{t("trips.print.heading", { app: APP_NAME })}</p>
          <h1 className="mt-2 text-[36px] font-semibold leading-tight [overflow-wrap:anywhere]">{trip.title}</h1>
          <p className={`mt-1 text-sm ${muted}`}>
            {fmtRange(trip.start_date, trip.end_date)}
            {trip.start_date && trip.end_date ? ` · ${tr("units.days", { count: daysBetween(trip.start_date, trip.end_date) })}` : ""}
          </p>
          {trip.description ? <p className="mt-3 max-w-xl text-sm">{trip.description}</p> : null}
        </header>

        {countries.length > 0 && (
          <section className="mt-8 border-t-2 border-[#15181E] pt-4">
            <h2 className="text-xl font-semibold">{t("common.route")}</h2>
            <ol className="mt-2 text-sm">
              {countries.map((c, i) => (
                <li key={c.id} className="print-break flex gap-3 border-t border-[#E7E1D6] py-1.5">
                  <span className={`w-8 shrink-0 font-mono text-xs ${muted}`}>{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">
                      {c.flag} {c.name}
                    </span>
                    {citiesOf.get(c.id)?.length ? <span className={`block text-xs ${muted}`}>{citiesOf.get(c.id)!.map((x) => x.name).join(" → ")}</span> : null}
                  </span>
                  <span className={`text-right text-xs ${muted}`}>{fmtRange(c.arrive_date, c.depart_date)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="mt-8 border-t-2 border-[#15181E] pt-4">
          <h2 className="text-xl font-semibold">{t("trips.print.dayByDay")}</h2>
          {!plan.length && <p className={`mt-2 text-sm ${muted}`}>{t("trips.print.noDays")}</p>}
          <ol className="mt-3 flex flex-col gap-4">
            {plan.map((d) => (
              <li key={d.date} className="print-break border-l-2 border-[#E8532F] pl-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#E8532F]">
                  {d.number ? `${tr("trips.print.dayNumber", { number: d.number })} · ` : ""}
                  {fmtDate(d.date, "EEEE, dd MMM yyyy")}
                  {d.places.length ? ` · ${d.places.join(", ")}` : ""}
                </p>
                {d.title ? <p className="mt-0.5 font-semibold">{d.title}</p> : null}
                <ul className="mt-1 text-sm">
                  {d.entries.map((e) => (
                    <li key={e.key} className="flex gap-3 py-0.5">
                      <span className={`w-12 shrink-0 font-mono text-xs leading-5 ${muted}`}>{e.time ?? "—"}</span>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{e.title}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        {live.length > 0 && (
          <section className="mt-8 border-t-2 border-[#15181E] pt-4">
            <h2 className="text-xl font-semibold">{t("common.bookings")}</h2>
            <ul className="mt-2 text-sm">
              {[...bookingById.values()].map((b) => (
                <li key={b.id} className="print-break flex flex-wrap justify-between gap-x-4 border-t border-[#E7E1D6] py-2">
                  <span className="min-w-0">
                    <span className="font-medium">{b.title}</span>
                    {b.from_label || b.to_label ? <span className={`block text-xs ${muted}`}>{[b.from_label, b.to_label].filter(Boolean).join(" → ")}</span> : null}
                    <span className={`block text-xs ${muted}`}>
                      {[b.start_at, b.end_at]
                        .filter((v): v is string => Boolean(v))
                        .map((v) => `${fmtDate(v.slice(0, 10), "EEE, dd MMM")}${v.length >= 16 ? ` ${v.slice(11, 16)}` : ""}`)
                        .join(" – ") || t("common.noDate")}
                      {b.status === "pending" ? " · pending" : ""}
                    </span>
                  </span>
                  <span className="text-right">
                    {b.confirmation_no ? <span className="block font-mono text-xs">#{b.confirmation_no}</span> : null}
                    {price(b.cost, b.currency) ? <span className="block text-xs">{price(b.cost, b.currency)}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {money && (
          <section className="print-break mt-8 border-t-2 border-[#15181E] pt-4">
            <h2 className="text-xl font-semibold">{t("common.budget")}</h2>
            <table className="mt-2 w-full text-sm">
              <tbody>
                {money.planned.map((row) => (
                  <tr key={row.category} className="border-t border-[#E7E1D6]">
                    <td className="py-1.5 capitalize">{row.category}</td>
                    <td className="py-1.5 text-right font-mono text-xs">{formatMoney(row.amount, money.currency)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-[#15181E] font-semibold">
                  <td className="py-1.5">{t("trips.print.totalBudget")}</td>
                  <td className="py-1.5 text-right font-mono text-xs">{money.total != null ? formatMoney(money.total, money.currency) : t("common.notSet")}</td>
                </tr>
              </tbody>
            </table>
          </section>
        )}
      </article>
    </div>
  );
}
