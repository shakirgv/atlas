"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { fmtNumber } from "@/lib/format";
import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { APP_NAME } from "@/lib/config";
import { canShareFile, copyImage, downloadBlob, embedFonts, fileSlug, fontStack, inlineImages, serializeSvg, svgToPng } from "@/lib/export-image";
import { cameraFor, worldMercator } from "@/lib/map-camera";
import { EXPORT_ASPECTS, EXPORT_PALETTES, exportSize, type ExportPalette } from "@/lib/map-export";
import type { MapCountryState } from "@/lib/map-status";
import { POSTER_TEMPLATES } from "@/lib/poster";
import { FILL_OPACITY } from "@/lib/status-palette";
import type { BadgeState } from "@/lib/badges";
import type { StatsView } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Segmented, Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useMapSnapshot, useTomTomCaption } from "@/components/map/map-snapshot";

/** The World Map export's social shapes, themes and two of its templates; the layout is the stats card. */
const SHAPES_ALLOWED = ["9:16", "1:1", "16:9"] as const;
type Shape = (typeof SHAPES_ALLOWED)[number];
type Template = "minimal" | "postcard";
type Theme = "light" | "dark";
export type StatsShow = { countries: boolean; continents: boolean; km: boolean; days: boolean; badges: boolean; map: boolean; year: boolean };
type Fonts = { display: string; body: string };

const SHOW_LABELS: Record<keyof StatsShow, string> = {
  get countries() { return tr("common.countries"); },
  get continents() { return tr("stats.share.continents"); },
  get km() { return tr("stats.share.kilometres"); },
  get days() { return tr("stats.daysOnRoad"); },
  get badges() { return tr("stats.share.topBadges"); },
  get map() { return tr("stats.share.miniMap"); },
  get year() { return tr("stats.share.yearLabel"); },
};

const nf = (n: number) => fmtNumber(Math.round(n), 0);

type PosterProps = { W: number; H: number; template: Template; palette: ExportPalette; fonts: Fonts; title: string; yearLabel: string; show: StatsShow; view: StatsView; badges: BadgeState[]; mapImage: string | null; caption: string; className?: string };

/** Height ÷ width of the whole world on Mercator without Antarctica. */
const WORLD_RATIO = 0.45;

/** Where the map goes: on top for tall and square shapes, on the right for wide ones. */
export function statsMapRect(W: number, H: number, show: StatsShow) {
  if (!show.map) return null;
  const u = Math.min(W, H) / 100;
  const pad = 7 * u;
  const inner = { x: pad, y: pad, w: W - pad * 2, h: H - pad * 2 };
  const wide = W > H * 1.2;
  return wide ? { x: inner.x + inner.w * 0.45, y: inner.y + 14 * u, w: inner.w * 0.55, h: inner.h - 26 * u } : { x: inner.x, y: inner.y + 20 * u, w: inner.w, h: Math.min(inner.w * WORLD_RATIO, inner.h * 0.4) };
}

/** Visited and planned countries in the share image's colours. */
export function statsFills(states: Record<string, MapCountryState>, p: ExportPalette) {
  return Object.fromEntries(Object.entries(states).flatMap(([code, s]) => (s.status === "visited" || s.status === "planned" ? [[code, p[s.status]]] : [])));
}

/** The share image as SVG with explicit colours, so the preview and the saved file are the same drawing. */
export const StatsPoster = forwardRef<SVGSVGElement, PosterProps>(function StatsPoster({ W, H, template, palette: p, fonts, title, yearLabel, show, view, badges, mapImage, caption, className }, ref) {
  const t = useTranslations();
  const u = Math.min(W, H) / 100;
  const pad = 7 * u;
  const card = template === "postcard";
  const bg = card ? p.paper : (p.bg ?? p.surface);
  const wide = W > H * 1.2;
  const inner = { x: pad, y: pad, w: W - pad * 2, h: H - pad * 2 };
  const mapRect = statsMapRect(W, H, show);
  const statsTop = wide || !mapRect ? inner.y + 20 * u : mapRect.y + mapRect.h + 8 * u;
  const statsW = wide && mapRect ? inner.w * 0.42 : inner.w;
  const stats = [
    show.countries && { big: `${view.countries.visited}`, small: "/ 195", label: "countries" },
    show.continents && { big: `${view.continentsVisited}`, small: "of 7", label: "continents" },
    show.km && { big: nf(view.distance.completed.km), small: "km", label: t("stats.share.aroundEarth", { laps: view.distance.completed.earthLaps.toFixed(1) }) },
    show.days && { big: nf(view.days.completed), small: "", label: t("stats.share.daysWord") },
  ].filter(Boolean) as { big: string; small: string; label: string }[];
  const cols = wide ? 1 : 2;
  const cellH = 15 * u;
  const top = badges.filter((b) => b.earned).sort((a, b) => (b.earned ?? "").localeCompare(a.earned ?? "")).slice(0, 3);
  const badgeY = statsTop + Math.ceil(stats.length / cols) * cellH + 4 * u;
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label={title} fontFamily={fonts.body}>
      <rect width={W} height={H} fill={card ? (p.bg ?? p.surface) : bg} />
      {card && <rect x={pad / 2} y={pad / 2} width={W - pad} height={H - pad} rx={3 * u} fill={p.paper} stroke={p.muted} strokeOpacity={0.25} strokeWidth={0.3 * u} />}
      <text x={inner.x} y={inner.y + 6 * u} fontFamily={fonts.display} fontSize={7.5 * u} fontWeight={600} fill={p.ink}>
        {title}
      </text>
      {show.year && (
        <text x={inner.x} y={inner.y + 12 * u} fontSize={3.6 * u} fill={p.muted} letterSpacing={0.1 * u}>
          {yearLabel.toUpperCase()}
        </text>
      )}
      {mapRect && (
        <g>
          <clipPath id="stats-map">
            <rect x={mapRect.x} y={mapRect.y} width={mapRect.w} height={mapRect.h} rx={2 * u} />
          </clipPath>
          <rect x={mapRect.x} y={mapRect.y} width={mapRect.w} height={mapRect.h} rx={2 * u} fill={p.ocean} />
          {mapImage && <image href={mapImage} x={mapRect.x} y={mapRect.y} width={mapRect.w} height={mapRect.h} preserveAspectRatio="none" clipPath="url(#stats-map)" />}
          <text x={mapRect.x + mapRect.w - 1.2 * u} y={mapRect.y + mapRect.h - 1.2 * u} textAnchor="end" fontSize={1.7 * u} fill={p.muted}>
            {caption}
          </text>
        </g>
      )}
      {stats.map((s, i) => {
        const x = inner.x + (i % cols) * (statsW / cols);
        const y = statsTop + Math.floor(i / cols) * cellH;
        return (
          <g key={s.label}>
            <text x={x} y={y + 8 * u} fontFamily={fonts.display} fontSize={10 * u} fontWeight={600} fill={p.ink}>
              {s.big}
              {s.small && (
                <tspan fontSize={4 * u} fill={p.muted} dx={1.2 * u}>
                  {s.small}
                </tspan>
              )}
            </text>
            <text x={x} y={y + 12.5 * u} fontSize={3.2 * u} fill={p.muted}>
              {s.label}
            </text>
          </g>
        );
      })}
      {show.badges &&
        top.map((b, i) => {
          const x = inner.x + i * (statsW / 3);
          const r = 4 * u;
          return (
            <g key={b.def.id} transform={`translate(${x + r},${badgeY + r})`}>
              <circle r={r} fill={p.accent} />
              <b.def.icon x={-2.2 * u} y={-2.2 * u} width={4.4 * u} height={4.4 * u} color="#FFFFFF" strokeWidth={2} />
              <text x={r + 1.6 * u} y={1.2 * u} fontSize={2.9 * u} fontWeight={600} fill={p.ink}>
                {b.def.title}
              </text>
            </g>
          );
        })}
      <text x={W - pad} y={H - pad + 2 * u} textAnchor="end" fontSize={2.8 * u} fill={p.muted} fontWeight={600} letterSpacing={0.15 * u}>
        {APP_NAME.toUpperCase()}
      </text>
    </svg>
  );
});

export function ShareStatsDialog({ onOpenChange, view, badges, states, yearLabel }: { onOpenChange: (o: boolean) => void; view: StatsView; badges: BadgeState[]; states: Record<string, MapCountryState>; yearLabel: string }) {
  const tx = useTranslations();
  const [shape, setShape] = useState<Shape>("9:16");
  const [theme, setTheme] = useState<Theme>("dark");
  const [template, setTemplate] = useState<Template>("minimal");
  const [title, setTitle] = useState(() => tx("map.export.myTravels"));
  const [show, setShow] = useState<StatsShow>({ countries: true, continents: true, km: true, days: true, badges: true, map: true, year: true });
  const [fonts, setFonts] = useState<Fonts>({ display: "serif", body: "sans-serif" });
  const [canShare, setCanShare] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setFonts({ display: fontStack("--font-fraunces"), body: fontStack("--font-geist") });
      setCanShare(canShareFile(new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" })));
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const base = EXPORT_ASPECTS[shape];
  const size = useMemo(() => exportSize(shape, 2), [shape]);
  const palette = EXPORT_PALETTES[theme];
  const caption = useTomTomCaption();
  // The world map is a TomTom picture for the map's rectangle, at the file's resolution.
  const mapRect = statsMapRect(base.width, base.height, show);
  const fills = useMemo(() => statsFills(states, palette), [states, palette]);
  const snapshot = useMapSnapshot(mapRect ? { width: mapRect.w, height: mapRect.h, pixelRatio: size.width / base.width, ...cameraFor(worldMercator(mapRect), mapRect), theme, fills, fillOpacity: FILL_OPACITY * 1.6 } : null);
  const name = `${fileSlug(title, "atlas-stats")}-${fileSlug(yearLabel)}-${shape.replace(":", "x")}`;
  const render = async () => {
    if (!svg.current) throw new Error(tx("map.export.previewNotReady"));
    const copy = svg.current.cloneNode(true) as SVGSVGElement;
    await inlineImages(copy);
    const css = await embedFonts([fonts.display, fonts.body]);
    return serializeSvg(copy, size, css);
  };
  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key);
    try {
      await task();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(e instanceof Error ? e.message : tx("map.export.imageFailed"));
    } finally {
      setBusy(null);
    }
  };
  const png = () => run("png", async () => downloadBlob(await svgToPng(await render(), size), `${name}.png`));
  const copy = () =>
    run("copy", async () => {
      await copyImage(await svgToPng(await render(), size));
      toast.success(tx("common.imageCopied"));
    });
  const share = () =>
    run("share", async () => {
      const blob = await svgToPng(await render(), size);
      await navigator.share({ files: [new File([blob], `${name}.png`, { type: "image/png" })], title });
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={tx("stats.shareStats")}
      description={tx("stats.share.description")}
      className="max-w-4xl"
      bodyClassName="md:overflow-y-hidden"
      footer={
        <>
          {canShare && (
            <Button variant="secondary" onClick={share} disabled={Boolean(busy) || snapshot.loading}>
              {busy === "share" ? <Loader2 className="animate-spin" /> : <Share2 />} {tx("common.share")}
            </Button>
          )}
          <Button variant="secondary" onClick={copy} disabled={Boolean(busy) || snapshot.loading}>
            {busy === "copy" ? <Loader2 className="animate-spin" /> : <Copy />} {tx("common.copyImage")}
          </Button>
          <Button onClick={png} disabled={Boolean(busy) || snapshot.loading}>
            {busy === "png" ? <Loader2 className="animate-spin" /> : <Download />} {tx("common.downloadPng")}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 pb-2 md:h-[calc(min(88vh,780px)-13rem)] md:grid-cols-[minmax(0,1fr)_280px] md:pb-0">
        <div className="grid h-[34dvh] place-items-center overflow-hidden rounded-xl bg-surface-2 p-3 md:h-full">
          <StatsPoster ref={svg} W={base.width} H={base.height} template={template} palette={palette} fonts={fonts} title={title} yearLabel={yearLabel} show={show} view={view} badges={badges} mapImage={snapshot.url} caption={caption} className="max-h-full max-w-full rounded-lg shadow-lift" />
        </div>
        <div className="flex flex-col gap-3.5 md:min-h-0 md:overflow-y-auto md:pe-2">
          <Field label={tx("common.title")} htmlFor="share-title">
            <Input id="share-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink/90">{tx("map.export.template")}</span>
            <Segmented size="sm" value={template} onChange={setTemplate} options={(["minimal", "postcard"] as const).map((t) => ({ value: t, label: POSTER_TEMPLATES[t].label }))} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink/90">{tx("memories.video.shape")}</span>
            <Segmented size="sm" value={shape} onChange={setShape} options={SHAPES_ALLOWED.map((s) => ({ value: s, label: s }))} />
            <span className="num text-xs text-muted">
              {size.width} × {size.height} px
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink/90">{tx("common.theme")}</span>
            <Segmented size="sm" value={theme} onChange={setTheme} options={[{ value: "light", label: tx("common.themeLight") }, { value: "dark", label: tx("common.themeDark") }]} />
          </div>
          <fieldset className="flex flex-col border-t border-border pt-3">
            <legend className="mb-1 text-[13px] font-medium text-ink/90">{tx("common.show")}</legend>
            {(Object.keys(SHOW_LABELS) as (keyof StatsShow)[]).map((k) => (
              <label key={k} className={cn("flex min-h-9 items-center justify-between gap-3 text-sm")}>
                {SHOW_LABELS[k]}
                <Switch checked={show[k]} onCheckedChange={(on) => setShow({ ...show, [k]: on })} aria-label={SHOW_LABELS[k]} />
              </label>
            ))}
          </fieldset>
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Check className="size-3.5" /> {tx("stats.share.exactPreview")}
          </p>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
