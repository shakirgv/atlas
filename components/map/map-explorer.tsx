"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ChevronUp, ImageDown, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { addCountries } from "@/actions/countries";
import { getCountry } from "@/lib/countries";
import { GEO_STATUS_META } from "@/lib/status";
import { mapView, type MapTrip } from "@/lib/map-trips";
import { cn } from "@/lib/utils";
import { useAutoCover } from "@/hooks/use-auto-cover";
import { ScopeToggle, useViewScope } from "@/components/common/scope-toggle";
import { Button } from "@/components/ui/button";
import { useDefaultTripId, useWorkspace } from "@/components/shell/workspace";
import type { PhotoBadge } from "@/lib/photo-pins";
import { GlobeMap } from "./globe-map";
import { RoutePanel } from "./route-panel";
import { DEFAULT_LAYERS, MapLegend, modesInUse, type Layers } from "./world-map";

// The export code only loads when the dialog opens.
const ExportDialog = dynamic(() => import("./export-dialog").then((m) => m.ExportDialog), { ssr: false });

const SCOPE_KEY = "atlas-map-scope";

export function MapExplorer({ trips, activeTripId, photoBadges }: { trips: MapTrip[]; activeTripId: string | null; photoBadges: { cities: PhotoBadge[]; countries: PhotoBadge[] } }) {
  const tx = useTranslations();
  const [exporting, setExporting] = useState(false);
  const ws = useWorkspace();
  const router = useRouter();
  const tripId = useDefaultTripId();
  const autoCover = useAutoCover();
  const [layers, setLayers] = useState<Layers>(DEFAULT_LAYERS);
  const [popover, setPopover] = useState<{ code: string; x: number; y: number } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hl, setHl] = useState<string | null>(null);
  const [hlLeg, setHlLeg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;
  const scope = useViewScope(SCOPE_KEY, Boolean(activeTrip));
  // Looking at a dream trip on its own shows its countries; elsewhere dreams wait for their chip.
  const shown: Layers = useMemo(() => ({ ...layers, dream: layers.dream || (scope === "trip" && Boolean(activeTrip?.dream)) }), [layers, scope, activeTrip]);
  const view = useMemo(() => mapView(trips, scope, activeTrip?.id ?? null, shown.dream), [trips, scope, activeTrip, shown.dream]);
  const hasDream = view.counts.dream > 0;

  // Photo badges of the trips in view only.
  const badges = useMemo(() => {
    const ids = new Set(view.trips.flatMap((t) => [...t.cities.map((c) => c.id), ...t.countries.map((c) => c.id)]));
    return { cities: photoBadges.cities.filter((b) => ids.has(b.key)), countries: photoBadges.countries.filter((b) => ids.has(b.key)) };
  }, [view.trips, photoBadges]);
  // The trip "Play route" plays: the one in focus, else the first in view with a route.
  const playTrip = scope === "trip" ? activeTrip : (view.trips.find((t) => t.id === activeTripId && !t.dream) ?? view.trips.find((t) => !t.dream && t.route.length > 1) ?? null);

  const onClick = (code: string, p: { x: number; y: number }) => {
    const id = view.inViewIds[code];
    if (id) return router.push(`/countries/${id}`);
    setPopover({ code, ...p });
  };

  const add = (code: string) =>
    start(async () => {
      if (!tripId) return void ws.openQuickAdd("trip");
      const res = await addCountries(tripId, [code]);
      if (!res.ok) return void toast.error(res.error);
      autoCover("country", res.data.ids);
      toast.success(`${getCountry(code)?.name} added to ${ws.trips.find((t) => t.id === tripId)?.title ?? "your trip"}`);
      setPopover(null);
    });

  const panel = (titled: boolean) => <RoutePanel trips={view.trips.filter((t) => !t.dream || shown.dream)} scope={scope} states={view.states} titled={titled} onAdd={() => ws.openQuickAdd("country")} onHoverCountry={setHl} onHoverLeg={setHlLeg} />;

  const info = popover ? getCountry(popover.code) : null;
  const st = popover ? view.states[popover.code] : null;
  const counts = view.counts;

  return (
    <div data-full-bleed className="-mx-4 -mb-32 -mt-6 grid h-[calc(100dvh-3.5rem-1px-64px-env(safe-area-inset-bottom))] grid-rows-[minmax(0,1fr)] md:-mx-8 md:-mb-16 md:-mt-8 md:h-[calc(100dvh-4rem-1px)] lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="relative min-h-0 overflow-hidden bg-ocean">
        <GlobeMap
          states={view.states}
          routes={view.routes}
          cities={view.cities}
          photoBadges={badges}
          layers={shown}
          onCountryClick={onClick}
          highlight={hl ?? popover?.code}
          highlightLeg={hlLeg}
          playTrip={playTrip}
          className="size-full"
          controlsClassName="max-lg:bottom-[84px]"
        />
        <Button variant="secondary" size="sm" onClick={() => setExporting(true)} className="absolute right-3 top-3 z-10 md:right-5 md:top-5">
          <ImageDown /> {tx("common.export")}
        </Button>
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col gap-2 pr-28 md:inset-x-5 md:top-5">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 self-start">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface/85 px-3 py-2 text-xs backdrop-blur" data-testid="map-stats">
              <span>
                {tr.rich("map.countVisited", { count: counts.visited, b: (c) => <b className="num font-display text-base">{c}</b> })}
              </span>
              <span>
                {tr.rich("map.countPlanned", { count: counts.planned, b: (c) => <b className="num font-display text-base">{c}</b> })}
              </span>
              <span>
                {tr.rich("map.countWishlist", { count: counts.wishlist, b: (c) => <b className="num font-display text-base">{c}</b> })}
              </span>
              {shown.dream && hasDream && (
                <span className="text-muted">
                  {tr.rich("map.countDream", { count: counts.dream, b: (c) => <b className="num font-display text-base text-ink">{c}</b> })}
                </span>
              )}
            </div>
            <ScopeToggle storageKey={SCOPE_KEY} value={scope} hasTrip={Boolean(activeTrip)} label={tx("map.shows")} className="bg-surface/85 backdrop-blur" />
          </div>
          <MapLegend
            className="pointer-events-auto"
            modes={modesInUse(view.routes)}
            hasPhotos={badges.cities.length > 0 || badges.countries.length > 0}
            hasDream={hasDream}
            layers={shown}
            onToggle={(k) => setLayers((l) => ({ ...l, [k]: !shown[k] }))}
          />
        </div>
        {popover && info && (
          <div className="absolute z-20 w-64 rounded-2xl border border-border bg-surface p-4 shadow-xl" style={{ left: `clamp(12px, ${popover.x - 128}px, calc(100% - 268px))`, top: `clamp(12px, ${popover.y + 12}px, calc(100% - 180px))` }} role="dialog" aria-label={`${info.name}`}>
            <button type="button" onClick={() => setPopover(null)} className="absolute right-2 top-2 grid size-8 place-items-center rounded-full text-muted hover:bg-ink/5" aria-label={tx("common.close")}>
              <X className="size-4" />
            </button>
            <div className="flex items-center gap-2.5">
              <span className="text-3xl leading-none">{info.flag}</span>
              <div>
                <p className="font-display text-lg font-semibold leading-tight">{info.name}</p>
                <p className="text-xs text-muted">{info.capital[0] ?? info.region}</p>
              </div>
            </div>
            <p className="mt-2 text-xs text-muted">{st ? tx("map.inTrip", { trip: st.tripTitle ?? "another trip", status: GEO_STATUS_META[st.status].label.toLowerCase() }) : tx("map.notInAnyTrip")}</p>
            <Button className="mt-3 w-full" size="sm" onClick={() => add(popover.code)} disabled={pending}>
              <Plus /> {ws.isAll || !ws.trips.find((t) => t.id === tripId) ? tr("map.addToTrip") : tr("map.addTo", { trip: ws.trips.find((t) => t.id === tripId)!.title })}
            </Button>
          </div>
        )}
        {/* Mobile bottom sheet */}
        <div className={cn("absolute inset-x-0 bottom-0 z-10 rounded-t-[22px] border-t border-border bg-surface shadow-[0_-8px_30px_rgb(0_0_0/0.12)] transition-[height] duration-300 lg:hidden", sheetOpen ? "h-[60%]" : "h-[68px]")}>
          <button type="button" onClick={() => setSheetOpen((o) => !o)} className="flex w-full items-center justify-between px-5 py-3" aria-expanded={sheetOpen}>
            <span className="flex flex-col items-start">
              <span className="font-display text-lg font-semibold">{tx("common.route")}</span>
              <span className="text-xs text-muted">{tr("units.countries", { count: view.trips.reduce((n, t) => n + t.countries.length, 0) })}</span>
            </span>
            <ChevronUp className={cn("size-5 text-muted transition-transform", sheetOpen && "rotate-180")} />
          </button>
          {sheetOpen && <div className="h-[calc(100%-68px)]">{panel(false)}</div>}
        </div>
      </div>
      <aside className="hidden min-h-0 border-l border-border bg-surface lg:block" aria-label={tx("map.routeOrderTitle")}>
        {panel(true)}
      </aside>
      {exporting && <ExportDialog trips={trips.filter((t) => !t.dream || t.id === activeTripId)} activeTripId={activeTripId} onOpenChange={setExporting} />}
    </div>
  );
}
