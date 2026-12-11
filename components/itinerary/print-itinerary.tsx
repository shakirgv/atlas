"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, CalendarRange, Flag, Globe2, Printer } from "lucide-react";
import type { CountryVM, PlaceVM } from "@/lib/data";
import type { Booking, ItineraryDay, ItineraryItem, Trip } from "@/lib/types";
import { ITEM_KIND_META } from "@/lib/item-icons";
import { planDay } from "@/lib/day-plan";
import { timeBlock } from "@/components/itinerary/stop-row";
import { fmtDate, fmtRange } from "@/lib/dates";
import { APP_NAME } from "@/lib/config";
import { bookingDetails, mapFrame, PRINT_OPTIONS, printHeading, printParam, selectPrintDays, type PrintOptions, type PrintScope, type PrintSelection } from "@/lib/print-itinerary";
import type { PlanEntry } from "@/lib/day-plan";
import { legKey, legMode, MAX_LEG_KM, type Leg } from "@/lib/day-schedule";
import { haversineKm } from "@/lib/utils";

import { useDayRoutes } from "@/hooks/use-day-routes";

import { setUrlParam } from "@/hooks/use-open-sections";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Segmented, Switch } from "@/components/ui/misc";

type PrintDay = { day: ItineraryDay; city: string | null; travel: string | null; stops: ItineraryItem[]; bookings: Booking[] };
type PrintCity = { id: string; name: string; trip_country_id: string; arrive_date: string | null; depart_date: string | null };

const OPTION_LABELS: Record<keyof PrintOptions, string> = {
  get addresses() { return tr("itinerary.print.addresses"); },
  get notes() { return tr("itinerary.print.notes"); },
  get checkboxes() { return tr("itinerary.print.checkboxes"); },
  get bookings() { return tr("itinerary.print.bookingDetails"); },
  get maps() { return tr("itinerary.print.dayMaps"); },
  get pages() { return tr("itinerary.print.onePerPage"); },
  get appendix() { return tr("itinerary.print.appendix"); },
};

/** The Essentials a printout ends with, per country. */
export type PrintEssentials = {
  countryId: string;
  numbers: { label: string; value: string }[];
  embassy: string | null;
  phrases: { code: string; name: string; phrasebook: { id: string; language: string; english: string; local_text: string; transliteration: string | null }[] }[];
};

const MAP_KEY = process.env.NEXT_PUBLIC_TOMTOM_MAP_KEY;
const MAP_W = 640;
const MAP_H = 280;

/**
 * Map images one or two at a time, each tried up to four times: TomTom answers too many at once with 429, which
 * left some days of a long trip without a map.
 */
const waiting: (() => void)[] = [];
let loading = 0;
function loadMapImage(src: string): Promise<boolean> {
  const once = () =>
    new Promise<boolean>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = src;
    });
  return new Promise((resolve) => {
    const run = async () => {
      loading++;
      let ok = false;
      for (let i = 0; i < 4 && !ok; i++) {
        if (i) await new Promise((r) => setTimeout(r, 1000 * 2 ** (i - 1)));
        ok = await once();
      }
      loading--;
      resolve(ok);
      waiting.shift()?.();
    };
    if (loading < 2) void run();
    else waiting.push(() => void run());
  });
}

/** A day's stops on a still map: the map image of their box, the route through them and numbered pins. */
function PrintDayMap({ entries }: { entries: PlanEntry[] }) {
  const t = useTranslations();
  const pins = entries.flatMap((e) => (e.place?.lat != null && e.place.lng != null ? [{ e, lat: e.place.lat, lng: e.place.lng }] : []));
  const [loaded, setLoaded] = useState<string | null>(null);
  // The way between each pin and the next, from the routing service as in the planner (walking up to 2 km, else by car).
  const legs: Leg[] = pins.slice(1).flatMap((p, i) => {
    const a = pins[i]!;
    const km = haversineKm(a, p);
    if (km < 0.03 || km > MAX_LEG_KM) return [];
    const mode = legMode(km);
    return [{ fromKey: a.e.key, toKey: p.e.key, from: { lat: a.lat, lng: a.lng }, to: { lat: p.lat, lng: p.lng }, km, mode, key: legKey(a, p, mode) }];
  });
  const routes = useDayRoutes(legs);
  const frame = mapFrame(pins, MAP_W, MAP_H);
  // TomTom's zoom levels count 512-pixel tiles, so at twice the size the same zoom shows the frame's area, sharp on paper.
  const src =
    MAP_KEY && frame
      ? `https://api.tomtom.com/map/1/staticimage?key=${MAP_KEY}&format=png&layer=basic&style=main&view=Unified&language=en-GB&center=${frame.center.lng.toFixed(6)},${frame.center.lat.toFixed(6)}&zoom=${frame.zoom}&width=${MAP_W * 2}&height=${MAP_H * 2}`
      : null;
  useEffect(() => {
    if (!src) return;
    let alive = true;
    void loadMapImage(src).then((ok) => alive && ok && setLoaded(src));
    return () => {
      alive = false;
    };
  }, [src]);
  if (!frame) return null;
  const line = (pts: { x: number; y: number }[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return (
    <figure className="print-break relative mt-3 overflow-hidden rounded-lg border border-[#E7E1D6] bg-[#F4F1EA]" style={{ aspectRatio: `${MAP_W} / ${MAP_H}`, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
      {src && loaded === src && <img src={src} alt="" className="absolute inset-0 size-full" />}
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="absolute inset-0 size-full" role="img" aria-label={t("itinerary.dayMap")}>
        {legs.map((l) => {
          const path = routes.get(l.key)?.path;
          // Along the streets once the route is in; until then (or without one) a dashed straight line.
          return path ? (
            <polyline key={l.key} points={line(path.map(([lng, lat]) => frame.project(lat, lng)))} fill="none" stroke="#E8532F" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
          ) : (
            <polyline key={l.key} points={line([frame.project(l.from.lat, l.from.lng), frame.project(l.to.lat, l.to.lng)])} fill="none" stroke="#E8532F" strokeWidth={2.5} strokeDasharray="6 6" strokeLinecap="round" opacity={0.85} />
          );
        })}
        {frame.points.map((p, i) => (
          <g key={pins[i]!.e.key}>
            <circle cx={p.x} cy={p.y} r={11} fill={ITEM_KIND_META[pins[i]!.e.kind].color} stroke="#fff" strokeWidth={2} />
            <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff" style={{ fontVariantNumeric: "tabular-nums" }}>
              {pins[i]!.e.number}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** Fills in what an address left out or got wrong: a country and a city that exist, and dates for a range. */
function settle(sel: PrintSelection, countries: CountryVM[], cities: PrintCity[], dates: string[]): PrintSelection {
  const city = cities.find((c) => c.id === sel.cityId);
  const countryId = countries.some((c) => c.id === sel.countryId) ? sel.countryId : (city?.trip_country_id ?? countries[0]?.id ?? null);
  const cityId = city ? city.id : (cities.find((c) => c.trip_country_id === countryId)?.id ?? cities[0]?.id ?? null);
  const scope: PrintScope = sel.scope === "city" && !cityId ? "country" : sel.scope;
  let { from, to } = sel;
  if (scope === "range" && !from && !to) {
    const country = countries.find((c) => c.id === countryId);
    from = country?.arrive_date ?? dates[0] ?? null;
    to = country?.depart_date ?? dates.at(-1) ?? null;
  }
  return { scope, countryId, cityId, from, to };
}

export function PrintItinerary({
  trip,
  countries,
  cities,
  days,
  places,
  essentials = [],
  initialSelection,
  initialOptions,
}: {
  essentials?: PrintEssentials[];
  trip: Trip;
  countries: CountryVM[];
  cities: PrintCity[];
  days: PrintDay[];
  places: PlaceVM[];
  initialSelection: PrintSelection;
  initialOptions: PrintOptions;
}) {
  const t = useTranslations();
  const dates = useMemo(() => days.flatMap((d) => (d.day.date ? [d.day.date] : [])).sort(), [days]);
  const [sel, setSel] = useState(() => settle(initialSelection, countries, cities, dates));
  const [options, setOptions] = useState(initialOptions);

  const chosen = useMemo(() => {
    const ids = new Set(selectPrintDays(days.map((d) => d.day), sel).map((d) => d.id));
    return days.filter((d) => ids.has(d.day.id));
  }, [days, sel]);
  const placeById = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  const country = countries.find((c) => c.id === sel.countryId) ?? null;
  const city = cities.find((c) => c.id === sel.cityId) ?? null;
  const cityCountry = city ? (countries.find((c) => c.id === city.trip_country_id) ?? null) : null;
  const heading = printHeading(sel, {
    appName: APP_NAME,
    trip,
    country: sel.scope === "city" ? cityCountry : country,
    city,
    dates: chosen.map((d) => d.day.date),
  });

  // Countries in route order, each with its chosen days. A country or the whole trip also shows the countries with none.
  const sections = countries
    .filter((c) => (sel.scope === "trip" ? true : sel.scope === "country" ? c.id === sel.countryId : chosen.some((d) => d.day.trip_country_id === c.id)))
    .map((c) => ({ country: c, days: chosen.filter((d) => d.day.trip_country_id === c.id) }));
  // A printout of one country or one city already names it in its title.
  const countryHeadings = sel.scope === "trip" || sel.scope === "range";

  // Next writes the page's own title once its metadata streams in, so the chosen one is put back whenever the head changes.
  useEffect(() => {
    const apply = () => {
      if (document.title !== heading.documentTitle) document.title = heading.documentTitle;
    };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [heading.documentTitle]);

  useEffect(() => {
    setUrlParam("scope", sel.scope);
    setUrlParam("country", sel.countryId);
    setUrlParam("city", sel.scope === "city" ? sel.cityId : null);
    setUrlParam("from", sel.scope === "range" ? sel.from : null);
    setUrlParam("to", sel.scope === "range" ? sel.to : null);
    setUrlParam("trip", null);
    for (const k of PRINT_OPTIONS) setUrlParam(k, printParam(k, options[k]));
  }, [sel, options]);

  const change = (patch: Partial<PrintSelection>) => setSel((prev) => settle({ ...prev, ...patch }, countries, cities, dates));
  const plannerHref = `/itinerary${sel.countryId ? `?country=${sel.scope === "city" && city ? city.trip_country_id : sel.countryId}` : ""}`;

  return (
    // The page is as wide as an A4 sheet less its margins, so what is on screen is what prints.
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" asChild>
          <Link href={plannerHref}>
            <ArrowLeft /> {t("itinerary.print.back")}
          </Link>
        </Button>
        <Button onClick={() => window.print()} disabled={!chosen.length}>
          <Printer /> {t("common.printOrPdf")}
        </Button>
      </div>

      <section aria-label={t("itinerary.print.whatToPrint")} className="no-print card mb-6 flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-2">
          <p className="eyebrow">{t("common.print")}</p>
          <Segmented
            className="self-start"
            value={sel.scope}
            onChange={(scope) => change({ scope })}
            options={[
              { value: "country", label: t("itinerary.print.selectedCountry"), icon: <Flag /> },
              ...(cities.length ? [{ value: "city" as const, label: t("itinerary.print.selectedCity"), icon: <Building2 /> }] : []),
              { value: "range", label: t("itinerary.print.dateRange"), icon: <CalendarRange /> },
              { value: "trip", label: t("common.wholeTrip"), icon: <Globe2 /> },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            {sel.scope === "country" && (
              <NativeSelect value={sel.countryId ?? ""} onChange={(e) => change({ countryId: e.target.value, cityId: null })} aria-label={t("common.country")} className="w-64 max-w-full">
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </NativeSelect>
            )}
            {sel.scope === "city" && (
              <NativeSelect value={sel.cityId ?? ""} onChange={(e) => change({ cityId: e.target.value, countryId: cities.find((c) => c.id === e.target.value)?.trip_country_id ?? sel.countryId })} aria-label={t("common.city")} className="w-64 max-w-full">
                {countries.map((c) => {
                  const list = cities.filter((x) => x.trip_country_id === c.id);
                  return list.length ? (
                    <optgroup key={c.id} label={`${c.flag} ${c.name}`}>
                      {list.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : null;
                })}
              </NativeSelect>
            )}
            {sel.scope === "range" && (
              <>
                <Input type="date" value={sel.from ?? ""} max={sel.to ?? undefined} onChange={(e) => change({ from: e.target.value || null })} aria-label={t("common.from")} className="w-44" />
                <span className="text-sm text-muted">{tr("itinerary.print.rangeTo")}</span>
                <Input type="date" value={sel.to ?? ""} min={sel.from ?? undefined} onChange={(e) => change({ to: e.target.value || null })} aria-label={t("common.to")} className="w-44" />
              </>
            )}
            <span className="num text-sm text-muted" aria-live="polite">
              {chosen.length ? tr("units.days", { count: chosen.length }) : t("itinerary.print.noDaysMatch")}
            </span>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <p className="eyebrow">{t("itinerary.print.include")}</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {PRINT_OPTIONS.map((k) => (
              <label key={k} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                <Switch checked={options[k]} onCheckedChange={(v) => setOptions((o) => ({ ...o, [k]: v }))} />
                {OPTION_LABELS[k]}
              </label>
            ))}
          </div>
        </div>
      </section>

      <article className="rounded-[16px] bg-white p-6 text-[#15181E] shadow-card print:rounded-none print:p-0 print:shadow-none sm:p-[14mm]">
        <header className="border-b-2 border-[#15181E] pb-5">
          <p className="text-xs uppercase tracking-[0.2em] text-[#61656e]">{heading.eyebrow}</p>
          <h1 className="mt-2 flex items-baseline gap-3 text-[40px] font-semibold leading-none">
            {heading.flag && <span>{heading.flag}</span>}
            {heading.title}
          </h1>
          <p className="mt-2 text-sm text-[#61656e]">{heading.range}</p>
        </header>
        {!chosen.length && sel.scope !== "trip" && sel.scope !== "country" && <p className="mt-8 text-sm text-[#61656e]">{t("itinerary.print.noSelection")}</p>}
        {sections.map(({ country: c, days: list }) => (
          <section key={c.id} className="mt-8">
            {countryHeadings && (
              <h2 className="print-break flex items-baseline gap-3 text-[28px] font-semibold">
                <span>{c.flag}</span> {c.name}
                <span className="text-sm font-normal text-[#61656e]">{fmtRange(c.arrive_date, c.depart_date)}</span>
              </h2>
            )}
            {!list.length && <p className="mt-2 text-sm text-[#61656e]">{t("itinerary.print.noDays")}</p>}
            <ol className="mt-4 flex flex-col gap-5">
              {list.map(({ day, city: cityName, travel, stops, bookings }) => {
                // One row for a stop and the booking it describes, as in the planner.
                const entries = planDay({ day, stops, bookings, places: placeById });
                return (
                  <li key={day.id} className={`print-break border-s-2 border-[#E8532F] ps-4 ${options.pages ? "print:break-before-page print:first:break-before-auto" : ""}`}>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#E8532F]">
                      {t("itinerary.day.number", { number: day.day_number })}
                      {day.date ? ` · ${fmtDate(day.date, "EEEE, dd MMM yyyy")}` : ""}
                      {travel ? ` · ${travel}` : cityName ? ` · ${cityName}` : ""}
                      {travel && <span className="ms-2 rounded-full border border-[#E8532F] px-1.5 py-px text-[10px] normal-case tracking-normal">{t("itinerary.print.travelDay")}</span>}
                    </p>
                    {day.title && <p className="mt-0.5 font-display text-lg font-semibold">{day.title}</p>}
                    {options.notes && day.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-[#61656e]">{day.notes}</p>}
                    <table className="mt-2 w-full text-sm">
                      <tbody>
                        {entries.map((e) => {
                          // A booking's own lines already give its address.
                          const address = e.place?.address ?? (!options.bookings && e.booking && (e.kind === "checkin" || e.kind === "checkout") ? e.booking.to_label : null);
                          return (
                            <tr key={e.key} className="border-t border-[#E7E1D6]">
                              <td className="w-8 py-1.5 pe-2 align-top text-xs tabular-nums text-[#61656e]">{e.number}</td>
                              <td className="w-32 py-1.5 pe-3 align-top text-xs tabular-nums">{timeBlock(e.start, e.end) || "—"}</td>
                              <td className="py-1.5 align-top">
                                <span className="font-medium">{e.title}</span>
                                <span className="ms-2 text-xs text-[#61656e]">{ITEM_KIND_META[e.kind].label}</span>
                                {e.badge && <span className="ms-2 text-xs text-[#61656e]">· {e.badge === "confirmed" ? t("itinerary.stop.badgeConfirmed") : e.badge === "pending" ? t("itinerary.stop.badgePending") : t("itinerary.stop.badgeBooked")}</span>}
                                {options.bookings && e.booking
                                  ? bookingDetails(e.booking, e.kind === "checkin" || e.kind === "checkout").map((line) => (
                                      <span key={line} className="block text-xs tabular-nums text-[#61656e]">
                                        {line}
                                      </span>
                                    ))
                                  : null}
                                {options.addresses && address && <span className="block text-xs text-[#61656e]">{address}</span>}
                                {options.notes && e.stop?.notes && <span className="block whitespace-pre-wrap text-xs text-[#61656e]">{e.stop.notes}</span>}
                              </td>
                              {options.checkboxes && <td className="w-6 py-1.5 align-top">{e.stop ? (e.stop.done ? "✓" : "☐") : ""}</td>}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {options.maps && <PrintDayMap entries={entries} />}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
        {options.appendix && <Appendix list={essentials.filter((x) => sections.some((sct) => sct.country.id === x.countryId && sct.days.length))} countries={countries} />}
      </article>
    </div>
  );
}

/** Emergency numbers, the embassy and the phrasebook of each country printed, from its Essentials. */
function Appendix({ list, countries }: { list: PrintEssentials[]; countries: CountryVM[] }) {
  const t = useTranslations();
  const shown = list.filter((x) => x.numbers.length || x.embassy || x.phrases.some((g) => g.phrasebook.length));
  if (!shown.length) return null;
  return (
    <section className="mt-10 border-t-2 border-[#15181E] pt-5 print:break-before-page" aria-label={t("itinerary.print.appendix")}>
      <h2 className="text-[28px] font-semibold">{t("itinerary.print.appendix")}</h2>
      {shown.map((x) => {
        const c = countries.find((y) => y.id === x.countryId);
        return (
          <div key={x.countryId} className="mt-5">
            {shown.length > 1 && c && (
              <h3 className="flex items-baseline gap-2 text-lg font-semibold">
                <span>{c.flag}</span> {c.name}
              </h3>
            )}
            <div className="mt-2 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
              {x.numbers.length > 0 && (
                <div className="print-break">
                  <p className="text-[11px] uppercase tracking-wider text-[#61656e]">{t("itinerary.print.emergencyNumbers")}</p>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-sm">
                    {x.numbers.map((n) => (
                      <div key={n.label} className="contents">
                        <dt className="text-[#61656e]">{n.label}</dt>
                        <dd className="font-semibold tabular-nums">{n.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              {x.embassy && (
                <div className="print-break">
                  <p className="text-[11px] uppercase tracking-wider text-[#61656e]">{t("itinerary.print.embassy")}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{x.embassy}</p>
                </div>
              )}
            </div>
            {x.phrases
              .filter((g) => g.phrasebook.length)
              .map((g) => (
                <div key={g.code} className="print-break mt-4">
                  <p className="text-[11px] uppercase tracking-wider text-[#61656e]">{t("itinerary.print.phrasebook")}{x.phrases.length > 1 ? ` · ${g.name}` : ""}</p>
                  <table className="mt-1 w-full text-sm">
                    <tbody>
                      {g.phrasebook.map((p) => (
                        <tr key={p.id} className="border-b border-[#E7E1D6] last:border-0">
                          <td className="py-1 pe-3 text-[#61656e]">{p.english}</td>
                          <td lang={p.language} className="py-1 pe-3 font-medium">
                            {p.local_text}
                          </td>
                          <td className="py-1 text-[#61656e]">{p.transliteration}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </div>
        );
      })}
    </section>
  );
}
