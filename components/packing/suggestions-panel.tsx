"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo } from "react";
import { ChevronDown, Plus, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { dismissSuggestions } from "@/actions/packing";
import { climateForStay, climateKey } from "@/lib/climate";
import { buildSuggestions, SUGGESTION_GROUP_LABEL, SUGGESTION_GROUPS, type Suggestion, type SuggestionContext } from "@/lib/packing-suggestions";
import { daysBetween } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { useClimate, useForecasts } from "@/hooks/use-climate";
import { usePackingUi } from "@/hooks/use-packing-ui";
import { usePacking } from "./store";

/** Coldest low, warmest high and wet days of the trip: forecasts when the stay is close, typical months otherwise. */
export function useTripClimate() {
  const { data } = usePacking();
  const { trip, stops, today } = data;
  const dated = useMemo(() => stops.map((s) => ({ ...s, arrive: s.arrive ?? trip.start, depart: s.depart ?? s.arrive ?? trip.end })), [stops, trip.start, trip.end]);
  const climate = useClimate(dated);
  const soon = useMemo(() => dated.filter((s) => s.arrive && s.arrive <= addDays(today, 14) && (s.depart ?? s.arrive) >= today), [dated, today]);
  const forecasts = useForecasts(soon);
  return useMemo(() => {
    let coldest: SuggestionContext["coldest"] = null;
    let warmest: SuggestionContext["warmest"] = null;
    let wet = 0;
    let days = 0;
    let wettest: { place: string; share: number } | null = null;
    for (const s of dated) {
      const key = climateKey(s.lat, s.lng);
      const months = climate.data[key];
      const typical = months ? climateForStay(months, s.arrive, s.depart) : null;
      const fc = (forecasts[key] ?? []).filter((d) => s.arrive && d.date >= s.arrive && d.date <= (s.depart ?? s.arrive));
      const low = fc.length ? Math.min(...fc.map((d) => d.tmin)) : typical?.tmin;
      const high = fc.length ? Math.max(...fc.map((d) => d.tmax)) : typical?.tmax;
      if (low !== undefined && (!coldest || low < coldest.temp)) coldest = { temp: low, place: s.name };
      if (high !== undefined && (!warmest || high > warmest.temp)) warmest = { temp: high, place: s.name };
      if (typical) {
        const n = typical.nights + 1;
        wet += typical.wetDays;
        days += n;
        const share = typical.wetDays / n;
        if (!wettest || share > wettest.share) wettest = { place: s.name, share };
      }
    }
    return { coldest, warmest, wetShare: days ? wet / days : null, wettest: wettest?.place ?? null, loading: climate.loading };
  }, [dated, climate, forecasts]);
}

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function SuggestionsPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const { data, items, add, run } = usePacking();
  const { trip } = data;
  const [ui, setUi] = usePackingUi(trip.id);
  const weather = useTripClimate();
  const dismissed = useMemo(() => [...trip.prefs.dismissed, ...ui.dismissed], [trip.prefs.dismissed, ui.dismissed]);

  const suggestions = useMemo(() => {
    const ctx: SuggestionContext = {
      coldest: weather.coldest,
      warmest: weather.warmest,
      wetShare: weather.wetShare,
      wettest: weather.wettest,
      days: trip.days ?? (trip.start && trip.end ? daysBetween(trip.start, trip.end) : null),
      entry: data.entry,
      bookings: data.bookings,
      destinations: data.destinations,
      home: data.home,
    };
    return buildSuggestions(ctx, items, dismissed);
  }, [weather, trip, data.entry, data.bookings, data.destinations, data.home, items, dismissed]);

  const dismiss = (ids: string[]) => {
    if (!data.ready) return setUi((u) => ({ dismissed: [...u.dismissed, ...ids] }));
    run(() => dismissSuggestions(trip.id, ids));
  };
  const restore = () => {
    setUi({ dismissed: [] });
    if (data.ready && trip.prefs.dismissed.length) run(() => dismissSuggestions(trip.id, null), "Dismissed suggestions are back");
    else toast.success(t("packing.suggestions.restored"));
  };
  const addSome = (list: Suggestion[]) => add(list.map((s) => ({ label: s.label, category: s.category, quantity: s.quantity, bookingId: s.bookingId })));

  if (!suggestions.length && !dismissed.length && !weather.loading) return null;
  const byGroup = SUGGESTION_GROUPS.map((g) => ({ g, list: suggestions.filter((s) => s.group === g) })).filter((x) => x.list.length);

  return (
    <section className="card p-4" aria-label={t("packing.suggestions.title")}>
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => onOpenChange(!open)} aria-expanded={open}>
        <Sparkles className="size-4 text-accent" aria-hidden />
        <h2 className="text-lg font-semibold">{t("packing.suggestions.title")}</h2>
        <span className="num rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium">{suggestions.length}</span>
        {weather.loading && <span className="text-xs text-muted">{t("packing.suggestions.loading")}</span>}
        <ChevronDown className={cn("ml-auto size-4 text-muted transition-transform", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && (
        <div className="mt-3 flex flex-col gap-4">
          {!suggestions.length && <p className="text-sm text-muted">{t("packing.suggestions.none")}</p>}
          {byGroup.map(({ g, list }) => (
            <div key={g}>
              <div className="mb-1.5 flex items-center gap-2">
                <h3 className="eyebrow">{SUGGESTION_GROUP_LABEL[g]}</h3>
                <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={() => addSome(list)}>
                  <Plus /> {t("packing.suggestions.addAll")}
                </Button>
                <Button variant="ghost" size="sm" className="h-7 text-muted" onClick={() => dismiss(list.map((s) => s.id))}>
                  {t("packing.suggestions.dismiss")}
                </Button>
              </div>
              <ul className="flex flex-col gap-1">
                {list.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-ink/[0.03]">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        {s.label}
                        {s.quantity > 1 && <span className="num ml-1 text-muted">×{s.quantity}</span>}
                        <span className="ml-2 text-xs text-muted">{s.category}</span>
                      </p>
                      {list[i - 1]?.reason !== s.reason && <p className="text-xs text-muted">{s.reason}</p>}
                    </div>
                    <Button variant="secondary" size="sm" className="h-8" onClick={() => addSome([s])} aria-label={t("packing.suggestions.addNamed", { name: s.label })}>
                      <Plus /> {t("packing.suggestions.add")}
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => dismiss([s.id])} aria-label={t("packing.suggestions.dismissNamed", { name: s.label })}>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {dismissed.length > 0 && (
            <button type="button" onClick={restore} className="self-start text-xs font-medium text-accent hover:underline">
              {t("packing.share.show")} {tr("units.dismissedSuggestions", { count: dismissed.length })} again
            </button>
          )}
        </div>
      )}
    </section>
  );
}
