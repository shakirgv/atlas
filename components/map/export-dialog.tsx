"use client";
import { useTranslations } from "next-intl";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Check, Clapperboard, Copy, Download, FileCode2, Loader2, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { canShareFile, copyImage, downloadBlob, embedFonts, fileSlug, fontStack, inlineImages, serializeSvg, svgToPng } from "@/lib/export-image";
import { cameraFor } from "@/lib/map-camera";
import { FILL_OPACITY } from "@/lib/status-palette";
import { EXPORT_ASPECTS, EXPORT_PALETTES, EXPORT_PRESETS, exportPresetFor, exportSize, type ExportAspect, type ExportPreset, type ExportTheme } from "@/lib/map-export";
import type { MapStatus } from "@/lib/map-status";
import type { MapTrip } from "@/lib/map-trips";
import { POSTER_TEMPLATES, posterData, posterPlan, posterProjection, type Framing, type PosterShow, type PosterTemplate } from "@/lib/poster";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Segmented, Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { VideoExportProgress, type VideoExportState } from "@/components/common/video-export-progress";
import { FALLBACK_NOTE, videoSupport, type VideoSupport } from "@/lib/video/encode";
import { useMapSnapshot, useTomTomCaption } from "./map-snapshot";
import { Poster, posterBackground, type PosterFonts } from "./poster";
import { recordRouteVideo, VIDEO_LENGTHS, VIDEO_SHAPES, videoSize, type VideoResolution, type VideoShape } from "./video-recorder";

export type ExportTrip = MapTrip;

const ALL = "all";
/** Image shapes: the three social sizes and a print poster. */
const IMAGE_SHAPES = ["9:16", "1:1", "16:9", "a3"] as const satisfies readonly ExportAspect[];
type ImageShape = (typeof IMAGE_SHAPES)[number];
const SHAPE_LABEL = (a: ExportAspect) => `${EXPORT_ASPECTS[a].label} (${a === "a3" ? "print" : a})`;
const MAX_PHOTOS = 4;

function Toggle({ label, checked, onChange, disabled, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string }) {
  return (
    <label className={cn("flex min-h-9 items-center justify-between gap-3 text-sm", disabled && "text-muted")}>
      <span className="flex flex-col">
        {label}
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </span>
      <Switch checked={checked && !disabled} onCheckedChange={onChange} aria-label={label} disabled={disabled} />
    </label>
  );
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col border-t border-border pt-3">
      <legend className="float-left mb-1 w-full text-[13px] font-medium text-ink/90">{title}</legend>
      <div className="clear-both flex flex-col">{children}</div>
    </fieldset>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <span className="text-[13px] font-medium text-ink/90">{children}</span>;
}

type VideoResult = { url: string; blob: Blob; ext: "mp4" | "webm" };

/** Image and video export. The preview is the very SVG that gets saved, so what you see is the file. */
export function ExportDialog({ trips, activeTripId, onOpenChange }: { trips: ExportTrip[]; activeTripId: string | null; onOpenChange: (open: boolean) => void }) {
  const tx = useTranslations();
  const [tab, setTab] = useState<"image" | "video">("image");
  const [scope, setScope] = useState(activeTripId ?? ALL);
  const active = trips.find((t) => t.id === scope);
  const [template, setTemplate] = useState<PosterTemplate>("minimal");
  const [aspect, setAspect] = useState<ImageShape>("9:16");
  const [theme, setTheme] = useState<ExportTheme>("dark");
  const [framing, setFraming] = useState<Framing>("trip");
  const [scale, setScale] = useState(2);
  const [title, setTitle] = useState(active?.title ?? "My travels");
  const [touchedTitle, setTouchedTitle] = useState(false);
  const [show, setShow] = useState<PosterShow>({ ...EXPORT_PRESETS.detailed.layers, dream: Boolean(active?.dream), stats: true, legend: true, dates: true, cityList: true, tripStats: true, photos: true });
  const preset = exportPresetFor(show);
  const allPhotos = useMemo(() => (active ? (active.photos ?? []) : []), [active]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const selected = picked ?? allPhotos.slice(0, 3).map((p) => p.id);
  const [busy, setBusy] = useState<string | null>(null);
  const [fonts, setFonts] = useState<PosterFonts>({ display: "serif", body: "sans-serif", hand: "cursive", mono: "monospace" });
  const [canShare, setCanShare] = useState(false);
  const [videoShape, setVideoShape] = useState<VideoShape>("9:16");
  const [videoLength, setVideoLength] = useState<(typeof VIDEO_LENGTHS)[number]>(15);
  const [videoTheme, setVideoTheme] = useState<"light" | "dark">("dark");
  const [videoRes, setVideoRes] = useState<VideoResolution>(1080);
  const [format, setFormat] = useState<VideoSupport>(null);
  const [rec, setRec] = useState<VideoExportState | null>(null);
  const [result, setResult] = useState<VideoResult | null>(null);
  const abort = useRef<AbortController | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  // Image files carry TomTom's copyright line; the video carries the Atlas watermark there and the line on its map.
  const caption = useTomTomCaption();

  useEffect(() => {
    const t = setTimeout(() => {
      setFonts({ display: fontStack("--font-fraunces"), body: fontStack("--font-geist"), hand: fontStack("--font-caveat"), mono: fontStack("--font-geist-mono") });
      setCanShare(canShareFile(new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" })));
    }, 0);
    let live = true;
    void videoSupport().then((s) => live && setFormat(s));
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, []);
  // A finished video's file lives until it's replaced or the dialog closes; a recording stops with the dialog.
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);
  useEffect(() => () => abort.current?.abort(), []);

  const list = useMemo(() => (active ? [active] : trips), [active, trips]);
  const photoUrls = useMemo(() => selected.map((id) => allPhotos.find((p) => p.id === id)?.url).filter((u): u is string => Boolean(u)), [selected, allPhotos]);
  const data = useMemo(() => posterData(list, { title, selectedPhotos: photoUrls }), [list, title, photoUrls]);
  const hasDream = list.some((t) => t.dream);
  const shown = show;

  const isVideo = tab === "video";
  // Clear (no background) is only for Minimal: the other templates are cards with their own paper.
  const imageTheme: ExportTheme = theme === "transparent" && template !== "minimal" ? "light" : theme;
  const palette = EXPORT_PALETTES[isVideo ? videoTheme : imageTheme];
  const size = isVideo ? videoSize(videoShape, videoRes) : exportSize(aspect, scale);
  const base = isVideo ? VIDEO_SHAPES[videoShape] : EXPORT_ASPECTS[aspect];
  const effFraming: Framing = isVideo ? "trip" : framing;
  const plan = useMemo(() => posterPlan(template, base.width, base.height, data, shown), [template, base.width, base.height, data, shown]);
  // The map itself is a TomTom picture for the poster's map rectangle, coloured like the live map.
  const mapRect = plan.map;
  const camera = useMemo(() => cameraFor(posterProjection(mapRect, effFraming, data.framePoints), mapRect), [mapRect, effFraming, data.framePoints]);
  const fills = useMemo(() => Object.fromEntries(Object.entries(data.states).flatMap(([code, st]) => (shown[st] ? [[code, palette[st]]] : []))), [data.states, shown, palette]);
  const snapshot = useMapSnapshot({ width: mapRect.w, height: mapRect.h, pixelRatio: isVideo ? 1 : size.width / base.width, ...camera, theme: (isVideo ? videoTheme : imageTheme) === "dark" ? "dark" : "light", fills, fillOpacity: FILL_OPACITY });
  const name = `${fileSlug(title, "atlas-map")}-${template}-${(isVideo ? videoShape : aspect).replace(":", "x")}`;

  const canVideo = Boolean(active) && (active?.legs.some((l) => l.from.lat != null && l.to.lat != null) ?? false);
  const videoBlocked = !format ? "This browser can't export video. Try Chrome, Edge or Safari." : !active ? "Pick one trip: the video flies its route." : !canVideo ? "This trip has no route to fly yet. Add cities with places on the map." : null;

  const render = async () => {
    if (!svg.current) throw new Error(tx("map.export.previewNotReady"));
    const copy = svg.current.cloneNode(true) as SVGSVGElement;
    await inlineImages(copy);
    const css = await embedFonts([fonts.display, fonts.body, fonts.hand, fonts.mono]);
    return serializeSvg(copy, size, css);
  };
  const run = async (key: string, task: () => Promise<void>) => {
    setBusy(key);
    try {
      await task();
    } catch (e) {
      // Closing the share sheet is not a failure.
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(e instanceof Error ? e.message : tx("map.export.imageFailed"));
    } finally {
      setBusy(null);
    }
  };
  const png = () => run("png", async () => downloadBlob(await svgToPng(await render(), size), `${name}.png`));
  const svgFile = () => run("svg", async () => downloadBlob(new Blob([await render()], { type: "image/svg+xml" }), `${name}.svg`));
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

  /** The poster at video size with a hole for the live map, as an image to draw over every frame. */
  const chromeImage = async (vPlan: ReturnType<typeof posterPlan>) => {
    const markup = renderToStaticMarkup(createElement(Poster, { template, plan: vPlan, data, show: shown, palette, fonts, framing: "trip", attribution: "", watermark: true, hole: true }));
    const el = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement as unknown as SVGSVGElement;
    await inlineImages(el);
    const css = await embedFonts([fonts.display, fonts.body, fonts.hand, fonts.mono]);
    const url = URL.createObjectURL(new Blob([serializeSvg(el, size, css)], { type: "image/svg+xml;charset=utf-8" }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      // Fonts inside an SVG image can land a moment after it decodes.
      await new Promise((r) => setTimeout(r, 120));
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const record = async () => {
    if (!active || videoBlocked) return;
    const ac = new AbortController();
    abort.current = ac;
    setResult(null);
    setRec({ phase: "preparing", label: tx("map.export.loadingRoute"), fraction: 0 });
    try {
      const vPlan = posterPlan(template, size.width, size.height, data, shown);
      const chrome = await chromeImage(vPlan);
      const states: Record<string, MapStatus> = data.states;
      const out = await recordRouteVideo({
        legs: active.legs,
        states,
        shown: { visited: shown.visited, planned: shown.planned, wishlist: shown.wishlist, dream: shown.dream },
        colors: { visited: palette.visited, planned: palette.planned, wishlist: palette.wishlist, dream: palette.dream, accent: palette.accent, ink: palette.ink, surface: palette.surface, muted: palette.muted },
        theme: videoTheme,
        size,
        mapRect: vPlan.map,
        background: posterBackground(template, palette) ?? palette.bg ?? "#000000",
        chrome,
        fonts: { display: fonts.display, body: fonts.body },
        seconds: videoLength,
        onProgress: (e) => setRec(e.phase === "tiles" ? { phase: "preparing", label: tx("map.export.loadingRoute"), fraction: e.fraction } : e),
        signal: ac.signal,
      });
      setResult({ url: URL.createObjectURL(out.blob), blob: out.blob, ext: out.ext });
      if (out.slowFrames > 0) console.warn(`[video export] ${out.slowFrames} slow frame(s); see the warnings above.`);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(e instanceof Error ? e.message : tx("map.export.recordFailed"));
    } finally {
      abort.current = null;
      setRec(null);
    }
  };
  const shareVideo = () =>
    run("share-video", async () => {
      if (!result) return;
      await navigator.share({ files: [new File([result.blob], `${name}.${result.ext}`, { type: result.blob.type })], title });
    });
  const canShareVideo = Boolean(result) && typeof navigator !== "undefined" && Boolean(navigator.canShare) && canShareFile(new File([result?.blob ?? new Blob()], `v.${result?.ext ?? "mp4"}`, { type: result?.blob.type || "video/mp4" }));

  const togglePhoto = (id: string) => setPicked((cur) => {
    const now = cur ?? selected;
    return now.includes(id) ? now.filter((x) => x !== id) : now.length >= MAX_PHOTOS ? now : [...now, id];
  });

  const footer = isVideo ? (
    rec ? (
      <Button variant="secondary" onClick={() => abort.current?.abort()}>
        <X /> {tx("common.cancel")}
      </Button>
    ) : result ? (
      <>
        <Button variant="secondary" onClick={record}>
          <Clapperboard /> {tx("map.export.recordAgain")}
        </Button>
        {canShareVideo && (
          <Button variant="secondary" onClick={shareVideo} disabled={Boolean(busy)}>
            {busy === "share-video" ? <Loader2 className="animate-spin" /> : <Share2 />} {tx("common.share")}
          </Button>
        )}
        <Button onClick={() => downloadBlob(result.blob, `${name}.${result.ext}`)}>
          <Download /> {tx("common.download")} {result.ext.toUpperCase()}
        </Button>
      </>
    ) : (
      <Button onClick={record} disabled={Boolean(videoBlocked)}>
        <Clapperboard /> {tx("map.export.recordVideo")}
      </Button>
    )
  ) : (
    <>
      <Button variant="secondary" onClick={svgFile} disabled={Boolean(busy) || snapshot.loading}>
        {busy === "svg" ? <Loader2 className="animate-spin" /> : <FileCode2 />} SVG
      </Button>
      <Button variant="secondary" onClick={copy} disabled={Boolean(busy) || snapshot.loading}>
        {busy === "copy" ? <Loader2 className="animate-spin" /> : <Copy />} {tx("common.copyImage")}
      </Button>
      {canShare && (
        <Button variant="secondary" onClick={share} disabled={Boolean(busy) || snapshot.loading}>
          {busy === "share" ? <Loader2 className="animate-spin" /> : <Share2 />} {tx("common.share")}
        </Button>
      )}
      <Button onClick={png} disabled={Boolean(busy) || snapshot.loading}>
        {busy === "png" ? <Loader2 className="animate-spin" /> : <Download />} {tx("common.downloadPng")}
      </Button>
    </>
  );

  const posterProps = { data, show: shown, palette, fonts, attribution: caption, watermark: isVideo, mapImage: snapshot.url };

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) abort.current?.abort();
        onOpenChange(open);
      }}
      title={isVideo ? tx("map.export.videoTitle") : tx("map.export.imageTitle")}
      description={isVideo ? tx("map.export.videoDescription") : tx("map.export.imageDescription")}
      className="max-w-5xl"
      bodyClassName="md:overflow-y-hidden"
      footer={footer}
    >
      <div className="grid gap-5 pb-2 md:h-[calc(min(88vh,820px)-13rem)] md:grid-cols-[minmax(0,1fr)_300px] md:grid-rows-[minmax(0,1fr)] md:pb-0">
        <div
          className={cn("relative z-10 grid h-[32dvh] place-items-center overflow-hidden rounded-xl p-3 max-md:sticky max-md:top-0 max-md:shadow-[0_-12px_0_var(--surface),0_8px_12px_-8px_rgb(0_0_0/0.2)] md:h-full", !isVideo && imageTheme === "transparent" ? "bg-[conic-gradient(#ddd_25%,#fff_0_50%,#ddd_0_75%,#fff_0)] bg-[length:20px_20px]" : "bg-surface-2")}
          data-testid="export-preview"
        >
          {isVideo && result ? (
            <video src={result.url} controls playsInline className="size-full min-h-0 rounded-lg object-contain" data-testid="video-preview" />
          ) : (
            <Poster ref={svg} template={template} plan={plan} framing={effFraming} {...posterProps} className="max-h-full max-w-full rounded-lg shadow-lift" />
          )}
          {snapshot.loading && !(isVideo && result) && (
            <span className="absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-surface/90 px-3 py-1 text-xs text-muted shadow-sm backdrop-blur" role="status">
              <Loader2 className="size-3.5 animate-spin" /> {tx("map.export.loadingMap")}
            </span>
          )}
          {isVideo && rec && <VideoExportProgress state={rec} fallback={format?.mode === "recorder"} className="absolute inset-x-6 bottom-6" />}
        </div>
        <div className="flex flex-col gap-3.5 md:min-h-0 md:overflow-y-auto md:pl-1 md:pr-3" data-testid="export-settings">
          <Segmented size="sm" className="w-full [&>button]:flex-1 [&>button]:justify-center" value={tab} onChange={setTab} options={[{ value: "image", label: tx("map.export.image") }, { value: "video", label: tx("map.export.video") }]} />
          {trips.length > 0 && (
            <Field label={tx("common.show")} htmlFor="export-scope">
              <NativeSelect
                id="export-scope"
                value={scope}
                disabled={Boolean(rec)}
                onChange={(e) => {
                  setScope(e.target.value);
                  setPicked(null);
                  setShow({ ...show, dream: Boolean(trips.find((t) => t.id === e.target.value)?.dream) });
                  if (!touchedTitle) setTitle(trips.find((t) => t.id === e.target.value)?.title ?? tx("map.export.myTravels"));
                }}
              >
                <option value={ALL}>{tx("common.allTrips")}</option>
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field label={tx("common.title")} htmlFor="export-title">
            <Input
              id="export-title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTouchedTitle(true);
              }}
            />
          </Field>
          <div className="flex flex-col gap-1.5">
            <Label>{tx("map.export.template")}</Label>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={tx("map.export.template")}>
              {(Object.keys(POSTER_TEMPLATES) as PosterTemplate[]).map((key) => (
                <TemplateThumb key={key} framing={effFraming} template={key} selected={template === key} onSelect={() => setTemplate(key)} {...posterProps} base={base} />
              ))}
            </div>
            <span className="text-xs text-muted">{POSTER_TEMPLATES[template].hint}</span>
          </div>

          {isVideo ? (
            <>
              <div className="flex flex-col gap-1.5">
                <Label>{tx("map.export.shape")}</Label>
                <Segmented size="sm" value={videoShape} onChange={setVideoShape} options={(Object.keys(VIDEO_SHAPES) as VideoShape[]).map((s) => ({ value: s, label: s }))} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>{tx("map.export.length")}</Label>
                <Segmented size="sm" value={String(videoLength)} onChange={(v) => setVideoLength(Number(v) as (typeof VIDEO_LENGTHS)[number])} options={VIDEO_LENGTHS.map((s) => ({ value: String(s), label: `${s}s` }))} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>{tx("common.theme")}</Label>
                <Segmented size="sm" value={videoTheme} onChange={setVideoTheme} options={[{ value: "light", label: tx("common.themeLight") }, { value: "dark", label: tx("common.themeDark") }]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>{tx("map.export.resolution")}</Label>
                <Segmented size="sm" value={String(videoRes)} onChange={(v) => setVideoRes(Number(v) as VideoResolution)} options={[{ value: "720", label: "720p" }, { value: "1080", label: "1080p" }]} />
                <span className="num text-xs text-muted" data-testid="video-format">
                  {size.width} × {size.height} px · {format ? format.label : tx("map.export.notSupported")}
                </span>
                {format?.mode === "recorder" && <span className="text-xs text-muted">{FALLBACK_NOTE}</span>}
              </div>
              {videoBlocked && <p className="rounded-lg bg-ink/5 p-2.5 text-xs text-muted">{videoBlocked}</p>}
            </>
          ) : (
            <>
              <Field label={tx("map.export.shape")} htmlFor="export-aspect">
                <NativeSelect id="export-aspect" value={aspect} onChange={(e) => setAspect(e.target.value as ImageShape)}>
                  {IMAGE_SHAPES.map((a) => (
                    <option key={a} value={a}>
                      {SHAPE_LABEL(a)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <div className="flex flex-col gap-1.5">
                <Label>{tx("map.export.framing")}</Label>
                <Segmented size="sm" value={framing} onChange={setFraming} options={[{ value: "trip", label: active ? tx("map.export.fitToTrip") : tx("map.export.fitToTrips") }, { value: "world", label: tx("map.export.wholeWorld") }]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>{tx("common.theme")}</Label>
                <Segmented
                  size="sm"
                  value={imageTheme}
                  onChange={setTheme}
                  options={[{ value: "light", label: tx("common.themeLight") }, { value: "dark", label: tx("common.themeDark") }, ...(template === "minimal" ? [{ value: "transparent" as const, label: tx("common.clear") }] : [])]}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>{tx("map.export.resolution")}</Label>
                <Segmented size="sm" value={String(scale)} onChange={(v) => setScale(Number(v))} options={[{ value: "1", label: "1x" }, { value: "2", label: "2x" }, { value: "3", label: "3x" }]} />
                <span className="num text-xs text-muted" data-testid="export-size">
                  {size.width} × {size.height} px
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>{tx("map.export.preset")}</Label>
                <Segmented<ExportPreset> size="sm" className="w-full [&>button]:flex-1 [&>button]:justify-center" value={preset ?? ("" as ExportPreset)} onChange={(p) => setShow({ ...show, ...EXPORT_PRESETS[p].layers })} options={(Object.keys(EXPORT_PRESETS) as ExportPreset[]).map((p) => ({ value: p, label: EXPORT_PRESETS[p].label }))} />
                <span className="text-xs text-muted" data-testid="export-preset-hint">
                  {preset ? EXPORT_PRESETS[preset].hint : tx("map.export.custom")}
                </span>
              </div>
            </>
          )}

          <SettingsGroup title={tx("common.mapLayers")}>
            <Toggle label={tx("enums.geoStatus.visited")} checked={show.visited} onChange={(v) => setShow({ ...show, visited: v })} />
            <Toggle label={tx("enums.geoStatus.planned")} checked={show.planned} onChange={(v) => setShow({ ...show, planned: v })} />
            <Toggle label={tx("enums.geoStatus.wishlist")} checked={show.wishlist} onChange={(v) => setShow({ ...show, wishlist: v })} />
            {hasDream && <Toggle label={tx("map.dream")} checked={shown.dream} onChange={(v) => setShow({ ...show, dream: v })} />}
            {!isVideo && (
              <>
                <Toggle label={tx("common.route")} checked={show.route} onChange={(v) => setShow({ ...show, route: v })} />
                <Toggle label={tx("map.cityDots")} checked={show.cities} onChange={(v) => setShow({ ...show, cities: v })} />
                <Toggle label={tx("map.export.transportIcons")} checked={show.transport} disabled={!show.route} onChange={(v) => setShow({ ...show, transport: v })} />
              </>
            )}
          </SettingsGroup>
          <SettingsGroup title={tx("common.details")}>
            <Toggle label={tx("common.dates")} checked={show.dates} disabled={!data.dates} hint={data.dates ? undefined : tx("common.noDatesYet")} onChange={(v) => setShow({ ...show, dates: v })} />
            <Toggle label={tx("map.export.citiesAndNights")} checked={show.cityList} disabled={!data.stays.length} hint={data.stays.length ? undefined : tx("map.export.noCities")} onChange={(v) => setShow({ ...show, cityList: v })} />
            <Toggle label={tx("map.export.tripStats")} checked={show.tripStats} disabled={!data.tripStats} hint={data.tripStats ? tx("map.export.tripStatsHint") : tx("map.export.noRoute")} onChange={(v) => setShow({ ...show, tripStats: v })} />
            <Toggle label={tx("map.export.worldStats")} checked={show.stats} disabled={!data.worldStats.length} onChange={(v) => setShow({ ...show, stats: v })} />
            <Toggle label={tx("map.export.legend")} checked={show.legend} onChange={(v) => setShow({ ...show, legend: v })} />
            <Toggle label={tx("common.photos")} checked={show.photos} disabled={!allPhotos.length} hint={allPhotos.length ? tx("map.export.upTo", { max: MAX_PHOTOS }) : active ? tx("map.export.tripNoPhotos") : tx("map.export.pickTripForPhotos")} onChange={(v) => setShow({ ...show, photos: v })} />
          </SettingsGroup>
          {show.photos && allPhotos.length > 0 && (
            <div className="flex flex-col gap-1.5" data-testid="photo-picker">
              <Label>
                {tx("common.photos")} <span className="num font-normal text-muted">{selected.length} / {MAX_PHOTOS}</span>
              </Label>
              <div className="grid grid-cols-4 gap-1.5">
                {allPhotos.map((p) => {
                  const on = selected.includes(p.id);
                  const order = selected.indexOf(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={on}
                      aria-label={on ? tx("map.export.removePhoto", { number: order + 1 }) : tx("common.addPhoto")}
                      onClick={() => togglePhoto(p.id)}
                      disabled={!on && selected.length >= MAX_PHOTOS}
                      className={cn("relative aspect-square cursor-pointer overflow-hidden rounded-lg border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40", on ? "border-accent" : "border-transparent hover:border-border")}
                    >
                      <img src={p.thumb} alt="" className="size-full object-cover" loading="lazy" />
                      {on && <span className="num absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-accent text-[11px] font-semibold text-white">{order + 1}</span>}
                    </button>
                  );
                })}
              </div>
              {template === "postcard" && <span className="text-xs text-muted">The first photo is the postcard&apos;s big picture.</span>}
            </div>
          )}
          {isVideo && <p className="text-xs text-muted">The video flies the route on the live map, with this template around it. It&apos;s rendered frame by frame once the map along the route has loaded, so it plays smoothly even on a slow connection.</p>}
        </div>
      </div>
    </ResponsiveDialog>
  );
}

/** A small live poster for each template, in the current shape, theme and trip. */
function TemplateThumb({ template, selected, onSelect, base, ...rest }: { template: PosterTemplate; selected: boolean; onSelect: () => void; base: { width: number; height: number } } & Omit<React.ComponentProps<typeof Poster>, "template" | "plan">) {
  const plan = useMemo(() => posterPlan(template, base.width, base.height, rest.data, rest.show), [template, base.width, base.height, rest.data, rest.show]);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn("flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 p-1 text-xs transition-colors", selected ? "border-accent" : "border-border hover:border-ink/30")}
      data-testid={`template-${template}`}
    >
      <span className="grid h-20 w-full place-items-center overflow-hidden rounded bg-surface-2">
        <Poster template={template} plan={plan} mapSlice {...rest} className="pointer-events-none max-h-full max-w-full" />
      </span>
      <span className="flex items-center gap-1">
        {selected && <Check className="size-3" />}
        {POSTER_TEMPLATES[template].label}
      </span>
    </button>
  );
}
