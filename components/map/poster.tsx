"use client";
import { forwardRef, useId, useMemo, type ReactNode } from "react";
import { pluralize } from "@/lib/plural";
import { geoPath } from "d3-geo";
import type { Feature, Geometry } from "geojson";
import { Check, Compass, House, Plane } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import type { ExportPalette } from "@/lib/map-export";
import { fmtDate } from "@/lib/dates";
import { fmtNumber, posterProjection, textSizes, type Framing, type PosterData, type PosterPlan, type PosterShow, type PosterTemplate, type Rect } from "@/lib/poster";
import { transportMeta, TRANSPORT_META } from "@/lib/transport";
import { TRANSPORT_MODES } from "@/lib/types";
import { buildRouteLegs, GHOST_DASH, modesInUse } from "./world-map";

export type PosterFonts = { display: string; body: string; hand: string; mono: string };
export type PosterShape = { id: string; code: string | null; feature: Feature<Geometry> };

/** The colour a template paints under everything; the video fills it first, then the map, then the poster on top. */
export function posterBackground(template: PosterTemplate, p: ExportPalette): string | null {
  if (template === "postcard") return p.bg ? p.paper : null;
  return p.bg;
}

type Props = {
  template: PosterTemplate;
  plan: PosterPlan;
  data: PosterData;
  show: PosterShow;
  palette: ExportPalette;
  fonts: PosterFonts;
  framing: Framing;
  shapes: PosterShape[];
  /** The credit line for the map's data. */
  attribution: string;
  /** Show the Atlas watermark in the credit's place instead of the credit line (the video). */
  watermark?: boolean;
  /** For the video: leave the background and the map out, so the live map shows through. */
  hole?: boolean;
  className?: string;
};

const approxWidth = (text: string, size: number, k = 0.55) => text.length * size * k;

/** A finished poster as SVG, drawn only with explicit colours so it survives being serialized. */
export const Poster = forwardRef<SVGSVGElement, Props>(function Poster(props, ref) {
  const { template, plan, data, palette: p, fonts, hole, className } = props;
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const bg = posterBackground(template, p);
  return (
    <svg ref={ref} viewBox={`0 0 ${plan.W} ${plan.H}`} xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label={data.title || "Travel map"} fontFamily={fonts.body}>
      {!hole && bg && <rect width={plan.W} height={plan.H} fill={bg} />}
      {!hole && <PosterMap {...props} clipId={`${id}-map`} />}
      {template === "minimal" && <Minimal {...props} />}
      {template === "postcard" && <Postcard {...props} uid={id} />}
      {template === "boarding" && <Boarding {...props} uid={id} />}
    </svg>
  );
});

/** The map in its rectangle: countries by status, the route, cities and home. */
function PosterMap({ plan, data, show, palette: p, framing, shapes, clipId, fonts }: Props & { clipId: string }) {
  const r = plan.map;
  const u = plan.u;
  const projection = useMemo(() => posterProjection(r, framing, data.framePoints), [r, framing, data.framePoints]);
  const path = useMemo(() => geoPath(projection), [projection]);
  const countries = useMemo(() => shapes.map((s) => ({ id: s.id, code: s.code, d: path(s.feature) ?? "" })).filter((s) => s.d), [shapes, path]);
  const legs = useMemo(() => data.routes.flatMap((route) => buildRouteLegs(route, projection)), [data.routes, projection]);
  const colorOf = (code: string | null) => {
    const s = code ? data.states[code] : undefined;
    return s && show[s] ? p[s] : p.land;
  };
  const labels = framing === "trip" && show.cities && data.cities.length <= 16;
  const stops = data.routes.flat();
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={r.r} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {framing === "trip" ? <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={p.ocean} /> : <path d={path({ type: "Sphere" }) ?? ""} fill={p.ocean} />}
        {countries.map((s) => (
          <path key={s.id} d={s.d} fill={colorOf(s.code)} stroke={p.landStroke} strokeWidth={0.8 * u} strokeLinejoin="round" />
        ))}
        {show.route && (
          <g fill="none" strokeLinecap="round">
            {legs.map((leg) => {
              const meta = transportMeta(leg.mode);
              const ghost = Boolean(leg.to.ghost);
              const dash = ghost ? GHOST_DASH : meta.arc.dash;
              return (
                <path
                  key={leg.key}
                  d={leg.d}
                  stroke={leg.mode && !ghost ? p.accent : p.muted}
                  strokeWidth={(ghost ? 1.6 : meta.arc.width * 1.5) * u}
                  strokeOpacity={ghost ? 0.6 : leg.mode ? 0.95 : 0.7}
                  strokeDasharray={dash ? dash.split(" ").map((n) => Number(n) * 1.6 * u).join(" ") : undefined}
                />
              );
            })}
          </g>
        )}
        {show.cities &&
          data.cities.map((c) => {
            const xy = projection([c.lng, c.lat]);
            return xy ? <circle key={c.id} cx={xy[0]} cy={xy[1]} r={5 * u} fill={p.surface} stroke={p.ink} strokeWidth={2 * u} /> : null;
          })}
        {show.route &&
          show.transport &&
          legs
            .filter((leg) => !leg.to.ghost && leg.length > 70 * u)
            .map((leg) => {
              const meta = transportMeta(leg.mode);
              const rr = 15 * u;
              return (
                <g key={`badge-${leg.key}`} transform={`translate(${leg.mid[0]},${leg.mid[1]})`}>
                  <circle r={rr} fill={p.surface} stroke={leg.mode ? p.accent : p.muted} strokeWidth={2 * u} />
                  <meta.icon x={-rr * 0.62} y={-rr * 0.62} width={rr * 1.24} height={rr * 1.24} color={leg.mode ? p.accent : p.muted} strokeWidth={2} />
                </g>
              );
            })}
        {show.route &&
          stops.map((pt, i) => {
            const xy = projection([pt.lng, pt.lat]);
            if (!xy || pt.ret) return null;
            if (pt.home) {
              const rr = 14 * u;
              return (
                <g key={`home-${i}`} transform={`translate(${xy[0]},${xy[1]})`}>
                  <circle r={rr} fill={p.surface} stroke={p.ink} strokeWidth={2 * u} />
                  <House x={-rr * 0.6} y={-rr * 0.6} width={rr * 1.2} height={rr * 1.2} color={p.ink} strokeWidth={2.2} />
                </g>
              );
            }
            if (pt.minor && !show.cities) return null;
            return <circle key={`stop-${i}`} cx={xy[0]} cy={xy[1]} r={(pt.minor ? 5 : 7.5) * u} fill={p.ink} stroke={p.surface} strokeWidth={2 * u} />;
          })}
        {labels &&
          stops
            .filter((pt) => !pt.ret && pt.name)
            .map((pt, i) => {
              const xy = projection([pt.lng, pt.lat]);
              if (!xy) return null;
              // Near the right edge the name goes on the dot's left, so the map's edge doesn't cut it off.
              const left = xy[0] + 12 * u + approxWidth(pt.name ?? "", 26 * u, 0.6) > r.x + r.w - 8 * u;
              return (
                <text key={`label-${i}`} x={xy[0] + (left ? -12 : 12) * u} y={xy[1] + 9 * u} textAnchor={left ? "end" : "start"} fontFamily={fonts.body} fontSize={26 * u} fontWeight={600} fill={p.ink} stroke={p.bg ?? p.surface} strokeWidth={6 * u} strokeLinejoin="round" paintOrder="stroke">
                  {pt.name}
                </text>
              );
            })}
      </g>
    </g>
  );
}

/** Status swatches and route modes, wrapping inside the box. */
function Legend({ box, data, show, palette: p, u, size, font }: { box: Rect; data: PosterData; show: PosterShow; palette: ExportPalette; u: number; size: number; font: string }) {
  const statuses = (["visited", "planned", "wishlist", "dream"] as const).filter((s) => show[s] && Object.values(data.states).includes(s));
  const modes = show.route ? TRANSPORT_MODES.filter((m) => modesInUse(data.routes).includes(m)) : [];
  const items: { key: string; w: number; node: (x: number, y: number) => ReactNode }[] = [
    ...statuses.map((s) => {
      const label = s[0]!.toUpperCase() + s.slice(1);
      return {
        key: s,
        w: size + approxWidth(label, size) + size * 0.9,
        node: (x: number, y: number) => (
          <g key={s}>
            <rect x={x} y={y - size * 0.74} width={size * 0.74} height={size * 0.74} rx={4 * u} fill={p[s]} />
            <text x={x + size} y={y}>
              {label}
            </text>
          </g>
        ),
      };
    }),
    ...modes.map((m) => {
      const meta = TRANSPORT_META[m];
      const lineW = size * 1.4;
      return {
        key: m,
        w: lineW + size * 0.35 + approxWidth(meta.label, size) + size * 0.9,
        node: (x: number, y: number) => (
          <g key={m}>
            <line x1={x} x2={x + lineW} y1={y - size * 0.34} y2={y - size * 0.34} stroke={p.accent} strokeWidth={Math.max(2.5, meta.arc.width * 1.5) * u} strokeLinecap="round" strokeDasharray={meta.arc.dash ? meta.arc.dash.split(" ").map((n) => Number(n) * 1.6 * u).join(" ") : undefined} />
            <text x={x + lineW + size * 0.35} y={y}>
              {meta.label}
            </text>
          </g>
        ),
      };
    }),
  ];
  const out: ReactNode[] = [];
  let x = box.x;
  let y = box.y + size;
  for (const it of items) {
    if (x > box.x && x + it.w > box.x + box.w) {
      x = box.x;
      y += size * 1.45;
      if (y > box.y + box.h + size * 0.5) break;
    }
    out.push(it.node(x, y));
    x += it.w;
  }
  return (
    <g fontFamily={font} fontSize={size} fill={p.muted}>
      {out}
    </g>
  );
}

function Credit({ box, text, palette: p, size, font, display, watermark, anchor = "start" }: { box: Rect; text: string; palette: ExportPalette; size: number; font: string; display: string; watermark?: boolean; anchor?: "start" | "end" }) {
  if (watermark) return <Watermark box={box} palette={p} size={size} font={display} anchor={anchor} />;
  return (
    <text x={anchor === "end" ? box.x + box.w : box.x} y={box.y + size * 1.1} textAnchor={anchor} fontFamily={font} fontSize={size} fill={p.muted} opacity={0.9}>
      {text}
    </text>
  );
}

/** The Atlas mark, as in the app's sidebar: a compass on a rounded badge, then the name. */
function Watermark({ box, palette: p, size, font, anchor }: { box: Rect; palette: ExportPalette; size: number; font: string; anchor: "start" | "end" }) {
  const badge = size * 1.45;
  const textSize = size * 1.25;
  const gap = size * 0.45;
  const width = badge + gap + approxWidth(APP_NAME, textSize, 0.58);
  const x = anchor === "end" ? box.x + box.w - width : box.x;
  const y = box.y + (box.h - badge) / 2;
  const icon = badge * 0.62;
  return (
    <g opacity={0.92} data-testid="poster-watermark">
      <rect x={x} y={y} width={badge} height={badge} rx={badge * 0.28} fill={p.ink} />
      <Compass x={x + (badge - icon) / 2} y={y + (badge - icon) / 2} width={icon} height={icon} color={p.surface} strokeWidth={2.2} />
      <text x={x + badge + gap} y={y + badge / 2} dominantBaseline="central" fontFamily={font} fontSize={textSize} fontWeight={600} letterSpacing={-0.01 * textSize} fill={p.ink}>
        {APP_NAME}
      </text>
    </g>
  );
}

/** Up to four photos side by side, cropped to fill. */
function Photos({ box, photos, gap, radius, uid }: { box: Rect; photos: string[]; gap: number; radius: number; uid: string }) {
  const n = photos.length;
  if (!n || box.h <= 0) return null;
  const w = Math.min(box.h * 1.25, (box.w - gap * (n - 1)) / n);
  return (
    <g>
      {photos.map((src, i) => {
        const x = box.x + i * (w + gap);
        return (
          <g key={src}>
            <clipPath id={`${uid}-ph${i}`}>
              <rect x={x} y={box.y} width={w} height={box.h} rx={radius} />
            </clipPath>
            <image href={src} x={x} y={box.y} width={w} height={box.h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${uid}-ph${i})`} />
          </g>
        );
      })}
    </g>
  );
}

function stayLine(s: { name: string; nights: number | null }) {
  return s.nights != null ? `${s.name} · ${pluralize(s.nights, "night")}` : s.name;
}

/** "Astana · 2 nights" lines that fit in `slots`, the last slot saying how many more there are. */
export function listLines(stays: { name: string; nights: number | null }[], slots: number) {
  if (slots <= 0) return [];
  if (stays.length <= slots) return stays.map(stayLine);
  return [...stays.slice(0, slots - 1).map(stayLine), `+${stays.length - (slots - 1)} more`];
}

function Minimal({ plan, data, palette: p, fonts, show, attribution, watermark }: Props) {
  const { u, boxes, has } = plan;
  const t = textSizes(u);
  const stats = data.tripStats;
  const statItems = stats ? [{ v: fmtNumber(stats.km), l: "KM" }, { v: String(stats.cities), l: stats.cities === 1 ? "CITY" : "CITIES" }, ...(stats.days ? [{ v: String(stats.days), l: stats.days === 1 ? "DAY" : "DAYS" }] : [])] : [];
  const listBox = boxes.cityList;
  const cols = plan.W > plan.H * 1.2 ? 2 : plan.H > plan.W * 1.2 ? 2 : 3;
  const lines = listLines(data.stays, plan.stays);
  return (
    <g>
      {plan.titleLines.map((line, i) => (
        <text key={i} x={boxes.title!.x} y={boxes.title!.y + plan.titleSize * 0.86 + i * plan.titleSize * 1.04} fontFamily={fonts.display} fontSize={plan.titleSize} fontWeight={600} fill={p.ink} letterSpacing={-1 * u}>
          {line}
        </text>
      ))}
      {has.dates && (
        <text x={boxes.dates!.x} y={boxes.dates!.y + t.dates} fontSize={t.dates} fill={p.muted} fontWeight={500}>
          {data.dates}
        </text>
      )}
      {has.tripStats &&
        statItems.map((s, i) => {
          const w = boxes.tripStats!.w / statItems.length;
          const x = boxes.tripStats!.x + i * w;
          return (
            <g key={s.l}>
              <text x={x} y={boxes.tripStats!.y + t.statValue * 0.9} fontFamily={fonts.display} fontSize={t.statValue} fontWeight={600} fill={p.ink}>
                {s.v}
              </text>
              <text x={x + 2 * u} y={boxes.tripStats!.y + t.statValue * 1.05 + t.statLabel * 1.1} fontSize={t.statLabel} fill={p.muted} letterSpacing={2 * u} fontWeight={600}>
                {s.l}
              </text>
            </g>
          );
        })}
      {has.worldStats && boxes.worldStats && (
        <text x={boxes.worldStats.x} y={boxes.worldStats.y + t.list} fontSize={t.list} fill={p.ink} fontWeight={500}>
          {data.worldStats.join("  ·  ")}
        </text>
      )}
      {has.cityList && listBox && (
        <g fontSize={t.list} fill={p.ink}>
          {lines.map((line, i) => {
            const col = i % cols;
            const rowI = Math.floor(i / cols);
            const room = listBox.w / cols - 10 * u;
            const fit = Math.max(4, Math.floor(room / (t.list * 0.5)));
            return (
              <text key={i} x={listBox.x + (col * listBox.w) / cols} y={listBox.y + t.list + rowI * t.list * 1.35}>
                {line.length > fit ? `${line.slice(0, fit - 1)}…` : line}
              </text>
            );
          })}
        </g>
      )}
      {has.photos && boxes.photos && <Photos box={boxes.photos} photos={data.photos} gap={14 * u} radius={14 * u} uid="mn" />}
      {has.legend && boxes.legend && <Legend box={boxes.legend} data={data} show={show} palette={p} u={u} size={t.legend} font={fonts.body} />}
      <Credit box={boxes.credit!} text={attribution} palette={p} size={t.credit} font={fonts.body} display={fonts.display} watermark={watermark} />
    </g>
  );
}

function Postcard({ plan, data, palette: p, fonts, show, attribution, watermark, uid }: Props & { uid: string }) {
  const { u, boxes, has, map } = plan;
  const t = textSizes(u);
  const stripe = 16 * u;
  const stamp = boxes.stamp!;
  const photo = boxes.photo!;
  const listText = listLines(data.stays, plan.stays).join("  /  ");
  const listBox = boxes.cityList;
  const perLine = listBox ? Math.max(10, Math.floor(listBox.w / (t.list * 1.2 * 0.42))) : 0;
  const wrapped: string[] = [];
  if (listBox) {
    let line = "";
    for (const part of listText.split("  /  ")) {
      const next = line ? `${line}  /  ${part}` : part;
      if (line && next.length > perLine) {
        wrapped.push(line);
        line = part;
      } else line = next;
    }
    if (line) wrapped.push(line);
  }
  const maxListLines = listBox ? Math.max(1, Math.round(listBox.h / (t.list * 1.2 * 1.35))) : 0;
  const stats = data.tripStats;
  return (
    <g>
      {/* Airmail edge */}
      {p.bg && (
        <g>
          <defs>
            <pattern id={`${uid}-air`} width={stripe * 4} height={stripe * 4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={stripe} height={stripe * 4} fill="#D64545" />
              <rect x={stripe * 2} width={stripe} height={stripe * 4} fill="#2F5DA8" />
            </pattern>
          </defs>
          <path d={`M0,0H${plan.W}V${plan.H}H0Z M${stripe},${stripe}V${plan.H - stripe}H${plan.W - stripe}V${stripe}Z`} fill={`url(#${uid}-air)`} fillRule="evenodd" opacity={0.85} />
        </g>
      )}
      {has.photos && photo.w > 0 && (
        <g>
          <clipPath id={`${uid}-photo`}>
            <rect x={photo.x} y={photo.y} width={photo.w} height={photo.h} rx={10 * u} />
          </clipPath>
          <image href={data.photos[0]} x={photo.x} y={photo.y} width={photo.w} height={photo.h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${uid}-photo)`} />
          {data.photos.length > 1 && (
            <Photos box={{ x: photo.x + 18 * u, y: photo.y + photo.h - 140 * u - 18 * u, w: Math.min(photo.w * 0.6, 3 * 150 * u), h: 140 * u }} photos={data.photos.slice(1)} gap={10 * u} radius={8 * u} uid={`${uid}-pc`} />
          )}
        </g>
      )}
      {/* Map inset frame */}
      <rect x={map.x} y={map.y} width={map.w} height={map.h} rx={map.r} fill="none" stroke={p.ink} strokeOpacity={0.85} strokeWidth={3 * u} />
      {/* Stamp */}
      {data.stamp && (
        <g transform={`rotate(6 ${stamp.x + stamp.w / 2} ${stamp.y + stamp.h / 2})`}>
          <rect x={stamp.x} y={stamp.y} width={stamp.w} height={stamp.h} fill={p.surface} stroke={p.surface} strokeWidth={10 * u} strokeDasharray={`${0.1 * u} ${9 * u}`} strokeLinecap="round" />
          <rect x={stamp.x + 8 * u} y={stamp.y + 8 * u} width={stamp.w - 16 * u} height={stamp.h - 16 * u} fill={p.accent} />
          <Plane x={stamp.x + stamp.w / 2 - 22 * u} y={stamp.y + 22 * u} width={44 * u} height={44 * u} color="#FFFFFF" strokeWidth={1.8} />
          <text x={stamp.x + stamp.w / 2} y={stamp.y + stamp.h * 0.68} textAnchor="middle" fontFamily={fonts.mono} fontSize={34 * u} fontWeight={700} fill="#FFFFFF" letterSpacing={2 * u}>
            {data.stamp.month}
          </text>
          <text x={stamp.x + stamp.w / 2} y={stamp.y + stamp.h * 0.86} textAnchor="middle" fontFamily={fonts.mono} fontSize={26 * u} fill="#FFFFFF" opacity={0.9}>
            {data.stamp.year}
          </text>
        </g>
      )}
      {data.stamp && (
        <g fill="none" stroke={p.ink} strokeOpacity={0.55} strokeWidth={2.5 * u}>
          <circle cx={stamp.x - 6 * u} cy={stamp.y + stamp.h * 0.62} r={58 * u} />
          <circle cx={stamp.x - 6 * u} cy={stamp.y + stamp.h * 0.62} r={46 * u} />
          {[-1, 0, 1].map((k) => (
            <path key={k} d={`M${stamp.x - 150 * u},${stamp.y + stamp.h * 0.62 + k * 16 * u} q${25 * u},${-12 * u} ${50 * u},0 t${50 * u},0 t${50 * u},0`} />
          ))}
          <text x={stamp.x - 6 * u} y={stamp.y + stamp.h * 0.62 + 7 * u} textAnchor="middle" fontFamily={fonts.mono} fontSize={18 * u} fill={p.ink} fillOpacity={0.6} stroke="none">
            {data.stamp.year}
          </text>
        </g>
      )}
      {plan.titleLines.map((line, i) => (
        <text key={i} x={boxes.title!.x} y={boxes.title!.y + plan.titleSize * 0.8 + i * plan.titleSize * 0.95} fontFamily={fonts.hand} fontSize={plan.titleSize} fontWeight={700} fill={p.ink} stroke={has.photos && i === 0 ? (p.bg ? p.paper : "#FFFFFF") : "none"} strokeWidth={10 * u} paintOrder="stroke" strokeLinejoin="round">
          {line}
        </text>
      ))}
      {has.dates && (
        <text x={boxes.dates!.x} y={boxes.dates!.y + t.dates * 1.05} fontFamily={fonts.hand} fontSize={t.dates * 1.25} fill={p.muted}>
          {data.dates}
        </text>
      )}
      {has.tripStats && stats && boxes.tripStats && (
        <text x={boxes.tripStats.x} y={boxes.tripStats.y + t.list * 1.15} fontFamily={fonts.hand} fontSize={t.list * 1.25} fill={p.ink}>
          {[`${fmtNumber(stats.km)} km`, `${stats.cities} ${stats.cities === 1 ? "city" : "cities"}`, stats.days ? `${stats.days} ${stats.days === 1 ? "day" : "days"}` : null].filter(Boolean).join("  ·  ")}
        </text>
      )}
      {has.cityList && listBox && (
        <g fontFamily={fonts.hand} fontSize={t.list * 1.2} fill={p.ink}>
          {wrapped.slice(0, maxListLines).map((line, i) => (
            <text key={i} x={listBox.x} y={listBox.y + t.list * 1.2 + i * t.list * 1.2 * 1.35}>
              {i === maxListLines - 1 && wrapped.length > maxListLines ? `${line} …` : line}
            </text>
          ))}
        </g>
      )}
      {has.legend && boxes.legend && <Legend box={boxes.legend} data={data} show={show} palette={p} u={u} size={t.legend * 0.9} font={fonts.body} />}
      <Credit box={boxes.credit!} text={attribution} palette={p} size={t.credit} font={fonts.body} display={fonts.display} watermark={watermark} />
    </g>
  );
}

/** Deterministic barcode bars from the title. */
function barcode(seed: string, n: number) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Array.from({ length: n }, () => {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return 1 + (Math.abs(h) % 3);
  });
}

function Boarding({ plan, data, palette: p, fonts, show, attribution, watermark, uid }: Props & { uid: string }) {
  const { u, boxes, has } = plan;
  const t = textSizes(u);
  const card = boxes.card!;
  const stub = boxes.stub!;
  const pad = 40 * u;
  const notch = 22 * u;
  const out = data.legs.filter((l) => !l.ret);
  const origin = data.legs[0];
  const dest = out.at(-1);
  const cardFill = p.bg ? p.surface : "#FFFFFF";
  const ink = p.bg ? p.ink : "#15181E";
  const muted = p.muted;
  let y = card.y + pad;
  const header = y;
  y += t.statLabel * 1.2;
  const titleY = y + plan.titleSize * 0.95;
  y = titleY + 30 * u;
  const codesY = y + 100 * u;
  y = codesY + 60 * u;
  const infoY = y;
  // Room for the info values, then the first row's separator below them (kept in step with boardingHead in lib/poster.ts).
  y += t.statLabel * 1.3 + t.list * 2.2 + 24 * u;
  const rowH = t.list * 1.55;
  const rows = data.legs.slice(0, plan.legRows);
  const more = data.legs.length - rows.length;
  const info = [
    { l: "DATES", v: data.dates ?? "—" },
    ...(data.tripStats ? [{ l: "CITIES", v: String(data.tripStats.cities) }, { l: "KM", v: fmtNumber(data.tripStats.km) }, ...(data.tripStats.days ? [{ l: "DAYS", v: String(data.tripStats.days) }] : [])] : []),
  ];
  const bars = barcode(data.title, 46);
  const barW = (stub.w * (has.photos ? 0.38 : 0.55)) / bars.reduce((s, b) => s + b + 1, 0);
  return (
    <g>
      <defs>
        <mask id={`${uid}-card`}>
          <rect x={card.x} y={card.y} width={card.w} height={card.h} rx={28 * u} fill="#FFFFFF" />
          <circle cx={card.x} cy={stub.y} r={notch} fill="#000000" />
          <circle cx={card.x + card.w} cy={stub.y} r={notch} fill="#000000" />
        </mask>
        <filter id={`${uid}-shadow`} x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx={0} dy={10 * u} stdDeviation={18 * u} floodColor="#000000" floodOpacity={0.28} />
        </filter>
      </defs>
      <g filter={`url(#${uid}-shadow)`}>
        <rect x={card.x} y={card.y} width={card.w} height={card.h} fill={cardFill} mask={`url(#${uid}-card)`} />
      </g>
      <line x1={card.x + notch + 10 * u} x2={card.x + card.w - notch - 10 * u} y1={stub.y} y2={stub.y} stroke={muted} strokeOpacity={0.7} strokeWidth={3 * u} strokeDasharray={`${10 * u} ${10 * u}`} />
      <text x={card.x + pad} y={header + t.statLabel} fontSize={t.statLabel} fontWeight={700} letterSpacing={5 * u} fill={p.accent}>
        BOARDING PASS
      </text>
      <text x={card.x + card.w - pad} y={header + t.statLabel} textAnchor="end" fontSize={t.statLabel} fontWeight={700} letterSpacing={5 * u} fill={muted}>
        ATLAS
      </text>
      <text x={card.x + pad} y={titleY} fontFamily={fonts.display} fontSize={plan.titleSize} fontWeight={600} fill={ink}>
        {plan.titleLines[0] ?? ""}
      </text>
      {origin && dest && (
        <g>
          <text x={card.x + pad} y={codesY} fontFamily={fonts.mono} fontSize={110 * u} fontWeight={700} fill={ink} letterSpacing={2 * u}>
            {origin.fromCode}
          </text>
          <text x={card.x + card.w - pad} y={codesY} textAnchor="end" fontFamily={fonts.mono} fontSize={110 * u} fontWeight={700} fill={ink} letterSpacing={2 * u}>
            {dest.toCode}
          </text>
          <line x1={card.x + pad + 230 * u} x2={card.x + card.w - pad - 230 * u} y1={codesY - 38 * u} y2={codesY - 38 * u} stroke={muted} strokeWidth={2.5 * u} strokeDasharray={`${8 * u} ${8 * u}`} />
          <g transform={`translate(${card.x + card.w / 2} ${codesY - 38 * u}) rotate(45)`}>
            <Plane x={-24 * u} y={-24 * u} width={48 * u} height={48 * u} color={p.accent} strokeWidth={2} />
          </g>
          <text x={card.x + pad} y={codesY + 40 * u} fontSize={t.statLabel * 1.1} fill={muted}>
            {origin.from}
          </text>
          <text x={card.x + card.w - pad} y={codesY + 40 * u} textAnchor="end" fontSize={t.statLabel * 1.1} fill={muted}>
            {dest.to}
          </text>
        </g>
      )}
      {(show.dates || show.tripStats) &&
        info
          .filter((i) => (i.l === "DATES" ? has.dates : has.tripStats))
          .map((i, k, list) => {
            const w = (card.w - 2 * pad) / Math.max(list.length, 1);
            const x = card.x + pad + k * w;
            return (
              <g key={i.l}>
                <text x={x} y={infoY + t.statLabel} fontSize={t.statLabel * 0.9} letterSpacing={3 * u} fontWeight={700} fill={muted}>
                  {i.l}
                </text>
                <text x={x} y={infoY + t.statLabel * 1.3 + t.list * 1.05} fontFamily={fonts.mono} fontSize={t.list} fontWeight={600} fill={ink}>
                  {i.v}
                </text>
              </g>
            );
          })}
      <g fontFamily={fonts.mono} fontSize={t.list * 0.92} fill={ink}>
        {rows.map((l, i) => {
          const ry = y + i * rowH;
          const meta = transportMeta(l.mode);
          const w = card.w - 2 * pad;
          return (
            <g key={i}>
              <line x1={card.x + pad} x2={card.x + card.w - pad} y1={ry - t.list * 0.95} y2={ry - t.list * 0.95} stroke={muted} strokeOpacity={0.25} strokeWidth={1.5 * u} />
              <meta.icon x={card.x + pad} y={ry - t.list * 0.78} width={t.list * 0.95} height={t.list * 0.95} color={l.mode ? p.accent : muted} strokeWidth={2} />
              <text x={card.x + pad + t.list * 1.4} y={ry}>
                {l.fromCode} → {l.toCode}
              </text>
              <text x={card.x + pad + w * 0.42} y={ry} fill={muted}>
                {l.date ? fmtDate(l.date, "dd MMM").toUpperCase() : "—"}
              </text>
              <text x={card.x + pad + w * 0.64} y={ry} fill={muted}>
                {l.time ?? "--:--"}
              </text>
              {l.booked ? (
                <Check x={card.x + card.w - pad - t.list} y={ry - t.list * 0.8} width={t.list} height={t.list} color={p.visited} strokeWidth={2.6} />
              ) : (
                <text x={card.x + card.w - pad} y={ry} textAnchor="end" fill={muted} fontSize={t.list * 0.7}>
                  {l.ret ? "OPEN" : "TBC"}
                </text>
              )}
            </g>
          );
        })}
        {more > 0 && (
          <text x={card.x + pad} y={y + rows.length * rowH} fill={muted} fontSize={t.list * 0.8}>
            +{more} more {more === 1 ? "leg" : "legs"}
          </text>
        )}
      </g>
      {/* Stub: barcode, photos, legend */}
      <g>
        {(() => {
          const top = stub.y + 34 * u;
          const h = Math.min(stub.h * 0.42, 120 * u);
          // Each bar starts where the ones before it (and their gaps) end.
          const starts = bars.reduce<number[]>((acc, b, i) => [...acc, i ? acc[i - 1]! + (bars[i - 1]! + 1) * barW : stub.x + pad], []);
          return bars.map((b, i) => (i % 2 === 0 ? <rect key={i} x={starts[i]} y={top} width={b * barW} height={h} fill={ink} /> : null));
        })()}
        {has.photos && <Photos box={{ x: stub.x + stub.w * 0.5, y: stub.y + 34 * u, w: stub.w * 0.5 - pad, h: Math.min(stub.h * 0.42, 120 * u) }} photos={data.photos} gap={10 * u} radius={10 * u} uid={`${uid}-st`} />}
        {has.legend && <Legend box={{ x: stub.x + pad, y: stub.y + 34 * u + Math.min(stub.h * 0.42, 120 * u) + 18 * u, w: stub.w - 2 * pad, h: stub.h * 0.3 }} data={data} show={show} palette={{ ...p, muted }} u={u} size={t.legend * 0.85} font={fonts.body} />}
      </g>
      <Credit box={boxes.credit!} text={attribution} palette={p.bg ? p : { ...p, muted: "#61656E" }} size={t.credit} font={fonts.body} display={fonts.display} watermark={watermark} anchor="end" />
    </g>
  );
}
