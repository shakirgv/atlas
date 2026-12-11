"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
/**
 * One recap slide as an SVG at 1080 × 1920, drawn as it looks `t` seconds after it appears. The story on screen,
 * the PNG, the ZIP and every video frame are this same component, so they always match. `t = Infinity` is the
 * finished slide (exports, reduced motion). Images go through `img()`, so an export can swap in data URLs.
 */
import { forwardRef, useId } from "react";
import { Award, Clock, Compass, Flag, Globe2, Navigation, Plane, Rocket, Snowflake, Thermometer, Train, User, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { badgeIcon, type FirstItem, type RecapPhoto, type RecapSlide, type RecapStory } from "@/lib/recap";
import { RECAP_BG, RECAP_INK, RECAP_MUTED } from "@/lib/recap-color";
import { countryFlag, countryName } from "@/lib/countries";
import { fmtDate } from "@/lib/dates";
import { distanceUnit, fmtDistance, fmtNumber, fmtTemp, KM_PER_MI } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/climate";
import { wrapText } from "@/lib/map-export";
import { formatMoney, EXPENSE_CATEGORY_META } from "@/lib/money";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { moodLabel } from "@/lib/memory-checks";
import { transportMeta } from "@/lib/transport";
import { STATUS_PALETTE } from "@/lib/status-palette";
import type { ExpenseCategory, PlaceCategory } from "@/lib/types";
import type { RecapMapPlan, RecapMapUrls } from "./recap-map";

export const SLIDE_W = 1080;
export const SLIDE_H = 1920;
const M = 96;

export type SlideFonts = { display: string; body: string; flags: string };
export type SlideAssets = {
  /** An image URL as the slide may use it: the same URL on screen, a data URL in an export. */
  img: (url: string | null | undefined) => string | null;
  map?: { plan: RecapMapPlan | null; urls: RecapMapUrls };
};

/** Background tone per slide: dark, a little different each time, so a story doesn't feel flat. */
const BG: Partial<Record<RecapSlide["key"], string>> = {
  numbers: "#101B26",
  distance: "#16161F",
  months: "#14202B",
  places: "#121A16",
  food: "#1D1510",
  firsts: "#1A1612",
  extremes: "#0F1A24",
  moods: "#1A1420",
  money: "#101F1E",
  badges: "#191512",
  outro: "#1A1410",
  tripsPlanned: "#14202B",
  plannedNumbers: "#101B26",
  prep: "#121A16",
  countdown: "#1A1410",
  planOutro: "#1A1410",
  planCover: "#14202B",
};
export const slideBackground = (key: RecapSlide["key"]) => BG[key] ?? RECAP_BG;

// ---------- motion: everything is a function of t ----------

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : x > 0 ? 1 : 0);
const easeOut = (u: number) => 1 - (1 - u) ** 3;
/** 0 → 1 between `start` and `start + dur` seconds. */
export const ease = (t: number, start: number, dur: number) => easeOut(clamp01((t - start) / dur));
/** A staggered reveal: fade in and rise. */
function reveal(t: number, i: number, base = 0.15) {
  const e = ease(t, base + i * 0.12, 0.55);
  return { opacity: e, transform: `translate(0 ${((1 - e) * 36).toFixed(1)})` };
}
/** Pop-in: scale from 0.4 with a little overshoot. */
function pop(t: number, start: number) {
  const u = clamp01((t - start) / 0.45);
  const s = u >= 1 ? 1 : 0.4 + 0.6 * (1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2);
  return { s: Math.max(0.01, s), o: clamp01(u * 2) };
}
const countUp = (value: number, t: number, start = 0.25, dur = 1.2) => value * ease(t, start, dur);
/** How far into the slide we are, 0..1, for the slow Ken Burns push. */
const kenBurns = (t: number, duration: number) => 1 + 0.08 * clamp01(t / Math.max(1, duration));

const int = (n: number) => fmtNumber(Math.round(n), 0);
const distValue = (km: number) => (distanceUnit() === "mi" ? km / KM_PER_MI : km);

// ---------- primitives ----------

type TextProps = { y: number; size: number; children: React.ReactNode; fill?: string; family: string; weight?: number; x?: number; anchor?: "start" | "middle" | "end"; opacity?: number };
function T({ y, size, children, fill = RECAP_INK, family, weight = 500, x = M, anchor = "start", opacity }: TextProps) {
  return (
    <text x={x} y={y} fontSize={size} fontFamily={family} fontWeight={weight} fill={fill} textAnchor={anchor} opacity={opacity}>
      {children}
    </text>
  );
}

/** A photo filling a rectangle, cropped, with a slow zoom. */
function Photo({ id, photo, x, y, w, h, r = 0, zoom, img }: { id: string; photo: { url: string | null; thumbUrl?: string | null; caption?: string | null }; x: number; y: number; w: number; h: number; r?: number; zoom: number; img: SlideAssets["img"] }) {
  const href = img(photo.url ?? photo.thumbUrl ?? null);
  const cx = x + w / 2;
  const cy = y + h / 2;
  return (
    <g>
      <clipPath id={id}>
        <rect x={x} y={y} width={w} height={h} rx={r} />
      </clipPath>
      <rect x={x} y={y} width={w} height={h} rx={r} fill="#1F2833" />
      {href && (
        <g clipPath={`url(#${id})`}>
          <image href={href} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" transform={`translate(${cx} ${cy}) scale(${zoom.toFixed(4)}) translate(${-cx} ${-cy})`} aria-label={photo.caption ?? undefined} />
        </g>
      )}
    </g>
  );
}

/** A dark wash over a photo so white text on it stays readable (AA). */
function Scrim({ id, from = 0.15, to = 0.92, y = 0, h = SLIDE_H }: { id: string; from?: number; to?: number; y?: number; h?: number }) {
  return (
    <>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#05070A" stopOpacity={from} />
        <stop offset="0.55" stopColor="#05070A" stopOpacity={(from + to) / 2} />
        <stop offset="1" stopColor="#05070A" stopOpacity={to} />
      </linearGradient>
      <rect x={0} y={y} width={SLIDE_W} height={h} fill={`url(#${id})`} />
    </>
  );
}

function Icon({ icon: I, x, y, size, color }: { icon: LucideIcon; x: number; y: number; size: number; color: string }) {
  return <I x={x} y={y} width={size} height={size} color={color} strokeWidth={1.75} />;
}

const FIRST_ICON: Record<FirstItem["kind"], LucideIcon> = { country: Flag, continent: Globe2, winter: Snowflake, train: Train, flight: Plane, solo: User, firstTrip: Rocket };
export function firstText(i: FirstItem) {
  switch (i.kind) {
    case "country":
      return tr("recap.firstCountry", { name: i.label });
    case "continent":
      return tr("recap.firstCountry", { name: i.label });
    case "winter":
      return tr("recap.firstWinter");
    case "train":
      return tr("recap.firstTrain");
    case "flight":
      return tr("recap.firstFlight");
    case "solo":
      return tr("recap.firstSolo");
    case "firstTrip":
      return tr("recap.firstTrip");
  }
}

const categoryLabel = (c: string) => PLACE_CATEGORY_META[c as PlaceCategory]?.label ?? c;
const categoryColor = (c: string) => PLACE_CATEGORY_META[c as PlaceCategory]?.color ?? RECAP_MUTED;
const monthYear = (iso: string) => fmtDate(iso, "MMMM yyyy");

// ---------- slides ----------

type BodyProps = { slide: RecapSlide; story: RecapStory; t: number; duration: number; f: SlideFonts; accent: string; assets: SlideAssets; uid: string };

function Body({ slide, story, t, duration, f, accent, assets, uid }: BodyProps) {
  const tx = useTranslations();
  const year = story.year;
  const eyebrow = (text: string, y = 230) => (
    <T y={y} size={38} family={f.body} fill={RECAP_MUTED} weight={500} opacity={ease(t, 0, 0.5)}>
      {text}
    </T>
  );
  const kb = kenBurns(t, duration);

  switch (slide.key) {
    case "cover": {
      const photos = slide.photos;
      const n = photos.length;
      const cols = n <= 1 ? 1 : 2;
      const rows = Math.ceil(n / cols);
      const gap = 8;
      const cellH = n ? (SLIDE_H - gap * (rows - 1)) / rows : 0;
      return (
        <>
          {photos.map((p, i) => {
            const row = Math.floor(i / cols);
            const lastAlone = i === n - 1 && n % cols === 1 && cols > 1;
            const w = lastAlone ? SLIDE_W : (SLIDE_W - gap * (cols - 1)) / cols;
            const x = lastAlone ? 0 : (i % cols) * (w + gap);
            return (
              <g key={p.id} opacity={ease(t, i * 0.12, 0.8)}>
                <Photo id={`${uid}c${i}`} photo={p} x={x} y={row * (cellH + gap)} w={w} h={cellH} zoom={kb + (i % 2) * 0.02} img={assets.img} />
              </g>
            );
          })}
          {n > 0 && <Scrim id={`${uid}s`} from={0.25} to={0.95} />}
          <g {...reveal(t, 0, 0.3)}>
            <T y={1270} size={92} family={f.display} weight={500}>
              {tx("recap.your")}
            </T>
          </g>
          <g {...reveal(t, 1, 0.3)}>
            <T y={1560} size={340} family={f.display} weight={600} fill={accent}>
              {String(year)}
            </T>
          </g>
          <g {...reveal(t, 2, 0.3)}>
            <T y={1690} size={92} family={f.display} weight={500}>
              {tx("recap.inTravel")}
            </T>
          </g>
        </>
      );
    }

    case "numbers": {
      const rows = [
        { value: slide.countries, label: slide.countries === 1 ? "country" : "countries" },
        { value: slide.cities, label: slide.cities === 1 ? "city" : "cities" },
        { value: slide.days, label: slide.days === 1 ? "day on the road" : tx("stats.share.daysWord") },
      ];
      return (
        <>
          {eyebrow(`${year} in numbers`)}
          {rows.map((r, i) => (
            <g key={r.label} {...reveal(t, i, 0.2)}>
              <T y={640 + i * 430} size={250} family={f.display} weight={600} fill={accent}>
                {int(countUp(r.value, t, 0.3 + i * 0.25))}
              </T>
              <T y={740 + i * 430} size={64} family={f.display} weight={500}>
                {r.label}
              </T>
            </g>
          ))}
        </>
      );
    }

    case "map":
    case "someday": {
      const plan = assets.map?.plan;
      const urls = assets.map?.urls;
      const dashed = slide.key === "someday" || slide.dashed;
      const legs = plan?.legs ?? [];
      const drawStart = 0.6;
      const drawDur = 3.2;
      const per = legs.length ? drawDur / legs.length : drawDur;
      const end = drawStart + drawDur;
      const zoom = 1.08 - 0.08 * ease(t, 0, end + 0.6);
      const rect = plan?.rect;
      const color = slide.key === "someday" ? STATUS_PALETTE.dark.dream : dashed ? STATUS_PALETTE.dark.planned : accent;
      const title = slide.key === "someday" ? "Someday" : dashed ? "Your planned routes" : `Your ${year} on the map`;
      const sub = `${slide.route.length === 1 ? "1 stop" : `${slide.route.length} stops`} · ${slide.countries.length === 1 ? "1 country" : `${slide.countries.length} countries`}${dashed && slide.key === "map" ? " · planned" : ""}`;
      return (
        <>
          {rect && (
            <g transform={`translate(${rect.x + rect.w / 2} ${rect.y + rect.h / 2}) scale(${zoom.toFixed(4)}) translate(${-(rect.x + rect.w / 2)} ${-(rect.y + rect.h / 2)})`}>
              <clipPath id={`${uid}m`}>
                <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} />
              </clipPath>
              <g clipPath={`url(#${uid}m)`}>
                <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill="#151B23" />
                {urls?.base && <image href={assets.img(urls.base) ?? undefined} x={rect.x} y={rect.y} width={rect.w} height={rect.h} preserveAspectRatio="none" />}
                {urls?.filled && <image href={assets.img(urls.filled) ?? undefined} x={rect.x} y={rect.y} width={rect.w} height={rect.h} preserveAspectRatio="none" opacity={ease(t, end - 0.4, 0.9)} />}
                <g fill="none" strokeLinecap="round">
                  {legs.map((leg, i) => {
                    const u = ease(t, drawStart + i * per, per * 1.1);
                    const meta = transportMeta(leg.mode);
                    if (dashed) return <path key={leg.key} d={leg.d} stroke={color} strokeWidth={5} strokeDasharray="14 12" opacity={u} />;
                    return <path key={leg.key} d={leg.d} stroke={color} strokeWidth={meta.arc.width * 2.6} pathLength={1} strokeDasharray="1 1" strokeDashoffset={(1 - u).toFixed(4)} />;
                  })}
                </g>
                {plan?.points.map((pt, i) => {
                  const xy = plan.projection([pt.lng, pt.lat]);
                  if (!xy) return null;
                  const p = pop(t, drawStart + Math.max(0, i - 1) * per + (i ? per : 0));
                  return <circle key={pt.id} cx={xy[0]} cy={xy[1]} r={11 * p.s} fill={RECAP_INK} stroke={RECAP_BG} strokeWidth={3} opacity={p.o} />;
                })}
              </g>
            </g>
          )}
          <rect x={0} y={0} width={SLIDE_W} height={MAP_TOP_FADE} fill={`url(#${uid}fade)`} />
          <linearGradient id={`${uid}fade`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.6" stopColor={RECAP_BG} stopOpacity={1} />
            <stop offset="1" stopColor={RECAP_BG} stopOpacity={0} />
          </linearGradient>
          {eyebrow(slide.key === "someday" ? "Dream trips" : String(year))}
          <g {...reveal(t, 0)}>
            <T y={330} size={76} family={f.display} weight={600}>
              {title}
            </T>
          </g>
          <g {...reveal(t, 1, end)}>
            <T y={1720} size={44} family={f.body} fill={RECAP_MUTED} weight={400}>
              {sub}
            </T>
          </g>
        </>
      );
    }

    case "flags": {
      const list = slide.countries;
      const per = list.length > 20 ? 6 : list.length > 9 ? 5 : 3;
      const cell = (SLIDE_W - M * 2) / per;
      const size = cell * 0.62;
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={420} size={150} family={f.display} weight={600} fill={accent}>
              {int(countUp(list.length, t, 0.2, 0.9))}
            </T>
            <T y={510} size={60} family={f.display}>
              {list.length === 1 ? "country" : "countries"}
              {slide.newCount ? ` · ${slide.newCount} new` : ""}
            </T>
          </g>
          {list.slice(0, 36).map((c, i) => {
            const cx = M + (i % per) * cell + cell / 2;
            const cy = 700 + Math.floor(i / per) * (cell * 1.25) + cell / 2;
            const p = pop(t, 0.7 + i * 0.09);
            return (
              <g key={c.code} opacity={p.o} transform={`translate(${cx} ${cy}) scale(${p.s.toFixed(3)})`}>
                <text x={0} y={size * 0.35} fontSize={size} fontFamily={f.flags} textAnchor="middle">
                  {c.flag}
                </text>
                <text x={0} y={size * 0.35 + 52} fontSize={per > 4 ? 24 : 32} fontFamily={f.body} fill={c.isNew ? accent : RECAP_MUTED} textAnchor="middle" fontWeight={c.isNew ? 600 : 400}>
                  {c.isNew ? tx("recap.newFlag") : c.name.length > 14 ? `${c.name.slice(0, 13)}…` : c.name}
                </text>
              </g>
            );
          })}
        </>
      );
    }

    case "distance": {
      const v = distValue(slide.km);
      const laps = slide.laps;
      const ring = 1 - ease(t, 0.5, 1.6) * Math.min(1, laps % 1 || (laps >= 1 ? 1 : laps));
      const rows: [LucideIcon, string][] = [
        [Plane, slide.flights === 1 ? "1 flight" : `${slide.flights} flights`],
        ...(slide.trains ? [[Train, slide.trains === 1 ? "1 train" : `${slide.trains} trains`] as [LucideIcon, string]] : []),
        [Clock, `About ${int(slide.transitHours)} hours in transit`],
      ];
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={620} size={v >= 100000 ? 180 : v >= 10000 ? 220 : 260} family={f.display} weight={600} fill={accent}>
              {int(countUp(v, t, 0.2, 1.4))}
            </T>
            <T y={720} size={64} family={f.display}>
              {tx("recap.kmTravelled", { unit: distanceUnit() })}
            </T>
          </g>
          <g {...reveal(t, 1, 0.6)}>
            <circle cx={SLIDE_W / 2} cy={1020} r={170} fill="none" stroke="#243140" strokeWidth={18} />
            <circle cx={SLIDE_W / 2} cy={1020} r={170} fill="none" stroke={accent} strokeWidth={18} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={ring.toFixed(4)} transform={`rotate(-90 ${SLIDE_W / 2} 1020)`} />
            <Icon icon={Globe2} x={SLIDE_W / 2 - 60} y={960} size={120} color={RECAP_INK} />
            <T x={SLIDE_W / 2} anchor="middle" y={1270} size={52} family={f.display}>
              {tx("recap.laps", { laps: laps >= 0.1 ? laps.toFixed(1) : "<0.1" })}
            </T>
          </g>
          {rows.map(([icon, text], i) => (
            <g key={text} {...reveal(t, 3 + i, 0.6)}>
              <Icon icon={icon} x={M} y={1400 + i * 110 - 44} size={56} color={accent} />
              <T x={M + 90} y={1400 + i * 110} size={48} family={f.body} weight={400}>
                {text}
              </T>
            </g>
          ))}
        </>
      );
    }

    case "flights": {
      const rows: [LucideIcon, string][] = [
        [Globe2, `${fmtDistance(slide.km, { digits: 0 })} in the air`],
        [Clock, `About ${int(slide.hours)} ${slide.hours === 1 ? "hour" : "hours"} flying`],
        ...(slide.longest ? [[Navigation, `Longest: ${slide.longest.route}, ${fmtDistance(slide.longest.km, { digits: 0 })}`] as [LucideIcon, string]] : []),
        ...(slide.topAirline ? [[Plane, `Most with ${slide.topAirline.name.length > 26 ? `${slide.topAirline.name.slice(0, 25)}…` : slide.topAirline.name} (${slide.topAirline.count})`] as [LucideIcon, string]] : []),
      ];
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <Icon icon={Plane} x={SLIDE_W / 2 - 80} y={300} size={160} color={accent} />
            <T x={SLIDE_W / 2} anchor="middle" y={720} size={260} family={f.display} weight={600} fill={accent}>
              {int(countUp(slide.count, t, 0.2, 1.2))}
            </T>
            <T x={SLIDE_W / 2} anchor="middle" y={820} size={64} family={f.display}>
              {slide.count === 1 ? "flight" : "flights"}
            </T>
          </g>
          {rows.map(([icon, text], i) => (
            <g key={text} {...reveal(t, 2 + i, 0.6)}>
              <Icon icon={icon} x={M} y={1100 + i * 120 - 44} size={56} color={accent} />
              <T x={M + 90} y={1100 + i * 120} size={46} family={f.body} weight={400}>
                {text}
              </T>
            </g>
          ))}
        </>
      );
    }

    case "months": {
      const set = new Set(slide.days);
      const cell = (SLIDE_W - M * 2 - 70) / 31;
      return (
        <>
          {eyebrow("Your busiest month")}
          <g {...reveal(t, 0)}>
            <T y={360} size={130} family={f.display} weight={600} fill={accent}>
              {MONTH_NAMES[slide.busiest]!}
            </T>
            <T y={440} size={46} family={f.body} fill={RECAP_MUTED} weight={400}>
              {slide.months[slide.busiest] === 1 ? "1 day on the road" : `${slide.months[slide.busiest]} days on the road`}
            </T>
          </g>
          {slide.months.map((_, m) => {
            const y = 560 + m * 92;
            const rowIn = ease(t, 0.4 + m * 0.07, 0.4);
            const daysInMonth = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
            return (
              <g key={m} opacity={rowIn}>
                <T y={y + 12} size={32} family={f.body} fill={m === slide.busiest ? RECAP_INK : RECAP_MUTED} weight={m === slide.busiest ? 600 : 400}>
                  {MONTH_NAMES[m]!.slice(0, 3)}
                </T>
                {Array.from({ length: daysInMonth }, (_, d) => {
                  const iso = `${year}-${String(m + 1).padStart(2, "0")}-${String(d + 1).padStart(2, "0")}`;
                  const on = set.has(iso);
                  return <rect key={d} x={M + 70 + d * cell + 2} y={y - 18} width={cell - 4} height={cell - 4} rx={5} fill={on ? (m === slide.busiest ? accent : STATUS_PALETTE.dark.visited) : "#1E2935"} opacity={on ? 0.35 + 0.65 * ease(t, 0.6 + m * 0.07 + d * 0.01, 0.3) : 1} />;
                })}
              </g>
            );
          })}
          <g {...reveal(t, 4, 0.8)}>
            <T y={1720} size={36} family={f.body} fill={RECAP_MUTED} weight={400}>
              {tx("recap.daysPerMonth")}
            </T>
          </g>
        </>
      );
    }

    case "topCity": {
      const photoH = 860;
      return (
        <>
          {slide.photo ? (
            <>
              <Photo id={`${uid}p`} photo={slide.photo} x={0} y={0} w={SLIDE_W} h={photoH + 200} zoom={kb} img={assets.img} />
              <Scrim id={`${uid}s`} from={0} to={1} y={photoH - 300} h={500} />
              <rect x={0} y={photoH + 200} width={SLIDE_W} height={SLIDE_H - photoH - 200} fill={slideBackground("topCity")} />
            </>
          ) : (
            <g opacity={ease(t, 0.1, 0.6)}>
              <text x={SLIDE_W / 2} y={720} fontSize={380} fontFamily={f.flags} textAnchor="middle">
                {slide.flag}
              </text>
            </g>
          )}
          {eyebrow("Your top city", slide.photo ? 1130 : 230)}
          {wrapText(slide.name, 14, 2).map((line, i) => (
            <g key={i} {...reveal(t, i, 0.3)}>
              <T y={1270 + i * 140} size={140} family={f.display} weight={600} fill={i === 0 ? accent : RECAP_INK}>
                {line}
              </T>
            </g>
          ))}
          <g {...reveal(t, 2, 0.5)}>
            <T y={1270 + Math.min(2, wrapText(slide.name, 14, 2).length) * 140 + 30} size={50} family={f.body} weight={400}>
              {`${slide.days === 1 ? "1 day" : `${int(countUp(slide.days, t, 0.6))} days`}${slide.places ? ` · ${slide.places === 1 ? "1 place visited" : `${slide.places} places visited`}` : ""}`}
            </T>
          </g>
        </>
      );
    }

    case "food": {
      const gap = 24;
      const w = slide.photos.length ? (SLIDE_W - M * 2 - gap * (slide.photos.length - 1)) / slide.photos.length : 0;
      const h = Math.min(w * 1.25, 560);
      const flags = slide.cuisines.map(countryFlag).join(" ");
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            {!slide.photos.length && <Icon icon={UtensilsCrossed} x={SLIDE_W / 2 - 80} y={330} size={160} color={accent} />}
            <T x={SLIDE_W / 2} anchor="middle" y={slide.photos.length ? 470 : 740} size={240} family={f.display} weight={600} fill={accent}>
              {int(countUp(slide.count, t, 0.2, 1.1))}
            </T>
            <T x={SLIDE_W / 2} anchor="middle" y={slide.photos.length ? 570 : 840} size={64} family={f.display}>
              {slide.count === 1 ? "dish tasted" : "dishes tasted"}
            </T>
          </g>
          {slide.photos.map((p, i) => {
            const x = M + i * (w + gap);
            const p0 = pop(t, 0.5 + i * 0.12);
            return (
              <g key={p.id} opacity={p0.o} transform={`translate(${x + w / 2} ${680 + h / 2}) scale(${(0.85 + 0.15 * p0.s).toFixed(3)}) translate(${-(x + w / 2)} ${-(680 + h / 2)})`}>
                <Photo id={`${uid}f${i}`} photo={p} x={x} y={680} w={w} h={h} r={22} zoom={1 + 0.04 * clamp01(t / duration)} img={assets.img} />
              </g>
            );
          })}
          <g {...reveal(t, 3, 0.5)}>
            <T x={SLIDE_W / 2} anchor="middle" y={slide.photos.length ? 1360 : 1060} size={48} family={f.body} weight={400}>
              {slide.cuisines.length === 1 ? tx("recap.recapSlide.from1Cuisine") : tx("recap.recapSlide.fromCuisines", { cuisinesCount: slide.cuisines.length })}
            </T>
            <text x={SLIDE_W / 2} y={slide.photos.length ? 1450 : 1150} fontSize={64} fontFamily={f.flags} textAnchor="middle">
              {flags.length > 40 ? `${slide.cuisines.slice(0, 10).map(countryFlag).join(" ")} …` : flags}
            </text>
          </g>
          {slide.favorites.length > 0 && (
            <g {...reveal(t, 5, 0.4)}>
              <T x={SLIDE_W / 2} anchor="middle" y={slide.photos.length ? 1580 : 1320} size={38} family={f.body} fill={RECAP_MUTED} weight={500}>
                {tx("recap.fiveStars")}
              </T>
              {slide.favorites.map((name, i) => (
                <T key={name} x={SLIDE_W / 2} anchor="middle" y={(slide.photos.length ? 1660 : 1410) + i * 80} size={52} family={f.display}>
                  {wrapText(name, 26, 1)[0]}
                </T>
              ))}
            </g>
          )}
        </>
      );
    }

    case "places": {
      const max = Math.max(1, ...slide.categories.map((c) => c.count));
      const barW = SLIDE_W - M * 2 - 300;
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={500} size={240} family={f.display} weight={600} fill={accent}>
              {int(countUp(slide.count, t))}
            </T>
            <T y={600} size={64} family={f.display}>
              {slide.count === 1 ? "place visited" : "places visited"}
            </T>
          </g>
          {slide.categories.map((c, i) => {
            const y = 760 + i * 90;
            const u = ease(t, 0.6 + i * 0.15, 0.7);
            return (
              <g key={c.category} opacity={ease(t, 0.5 + i * 0.15, 0.4)}>
                <T y={y} size={40} family={f.body} weight={400}>
                  {categoryLabel(c.category)}
                </T>
                <rect x={M + 260} y={y - 30} width={Math.max(12, (c.count / max) * barW * u)} height={36} rx={18} fill={categoryColor(c.category)} />
                <T x={SLIDE_W - M} anchor="end" y={y} size={40} family={f.body} weight={600}>
                  {String(c.count)}
                </T>
              </g>
            );
          })}
          {slide.favorites.length > 0 && (
            <g {...reveal(t, 6, 0.4)}>
              <T y={1200} size={38} family={f.body} fill={RECAP_MUTED} weight={500}>
                {tx("recap.favourites")}
              </T>
            </g>
          )}
          {slide.favorites.map((p, i) => (
            <g key={p.name} {...reveal(t, 7 + i, 0.4)}>
              <T y={1300 + i * 110} size={60} family={f.display}>
                {wrapText(p.name, 22, 1)[0]}
              </T>
              <T x={SLIDE_W - M} anchor="end" y={1300 + i * 110} size={44} family={f.body} fill={STATUS_PALETTE.dark.planned}>
                {p.rating ? `${p.rating} ★` : tx("recap.mustSee")}
              </T>
            </g>
          ))}
        </>
      );
    }

    case "firsts":
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={400} size={110} family={f.display} weight={600}>
              {slide.items.length === 1 ? "A first" : "Firsts"}
            </T>
          </g>
          {slide.items.map((item, i) => {
            const y = 600 + i * 220;
            return (
              <g key={`${item.kind}-${item.label}`} {...reveal(t, 1 + i, 0.3)}>
                <rect x={M} y={y} width={SLIDE_W - M * 2} height={180} rx={36} fill="#FFFFFF" fillOpacity={0.06} />
                <circle cx={M + 100} cy={y + 90} r={56} fill={accent} fillOpacity={0.18} />
                <Icon icon={FIRST_ICON[item.kind]} x={M + 72} y={y + 62} size={56} color={accent} />
                {wrapText(firstText(item), 24, 2).map((line, j, lines) => (
                  <T key={j} x={M + 200} y={y + 90 + 18 - (lines.length - 1) * 30 + j * 60} size={52} family={f.display}>
                    {line}
                  </T>
                ))}
              </g>
            );
          })}
        </>
      );

    case "extremes": {
      const rows: { icon: LucideIcon; label: string; value: string; note: string | null }[] = [];
      if (slide.coldest) rows.push({ icon: Thermometer, label: tx("recap.coldestDay"), value: fmtTemp(slide.coldest.tmin), note: [slide.coldest.city, slide.coldest.date ? fmtDate(slide.coldest.date, "dd MMM") : null, slide.coldest.measured ? null : "typical"].filter(Boolean).join(" · ") });
      if (slide.north) rows.push({ icon: Navigation, label: tx("recap.northernmost"), value: slide.north.city, note: `${Math.abs(slide.north.lat).toFixed(1)}° ${slide.north.lat >= 0 ? "N" : "S"}` });
      if (slide.farthest) rows.push({ icon: Compass, label: tx("recap.farthestFromHome"), value: slide.farthest.city, note: `${int(distValue(slide.farthest.km))} ${distanceUnit()} away` });
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={400} size={110} family={f.display} weight={600}>
              {tx("recap.extremes")}
            </T>
          </g>
          {rows.map((r, i) => {
            const y = 620 + i * 360;
            return (
              <g key={r.label} {...reveal(t, 1 + i, 0.3)}>
                <Icon icon={r.icon} x={M} y={y - 52} size={64} color={accent} />
                <T x={M + 96} y={y} size={40} family={f.body} fill={RECAP_MUTED} weight={500}>
                  {r.label}
                </T>
                <T y={y + 130} size={r.value.length > 14 ? 84 : 110} family={f.display} weight={600}>
                  {r.value}
                </T>
                {r.note && (
                  <T y={y + 205} size={42} family={f.body} fill={RECAP_MUTED} weight={400}>
                    {r.note}
                  </T>
                )}
              </g>
            );
          })}
        </>
      );
    }

    case "memory": {
      const lines = wrapText(slide.excerpt, 26, 7);
      const photoH = slide.photo ? 760 : 0;
      const top = slide.photo ? photoH + 120 : 560;
      return (
        <>
          {slide.photo && (
            <>
              <Photo id={`${uid}p`} photo={slide.photo} x={0} y={0} w={SLIDE_W} h={photoH} zoom={kb} img={assets.img} />
              <Scrim id={`${uid}s`} from={0} to={1} y={photoH - 260} h={262} />
            </>
          )}
          {!slide.photo && eyebrow("A memory")}
          <g {...reveal(t, 0, 0.2)}>
            <T y={top} size={190} family={f.display} fill={accent} weight={600}>
              “
            </T>
          </g>
          {lines.map((line, i) => (
            <g key={i} {...reveal(t, 1 + i * 0.6, 0.3)}>
              <T y={top + 110 + i * 84} size={60} family={f.display} weight={400}>
                {line}
              </T>
            </g>
          ))}
          <g {...reveal(t, 2 + lines.length * 0.6, 0.3)}>
            <T y={top + 190 + lines.length * 84} size={40} family={f.body} fill={RECAP_MUTED} weight={400}>
              {[slide.title, fmtDate(slide.date, "dd MMM yyyy"), slide.city].filter(Boolean).join("  ·  ")}
            </T>
          </g>
        </>
      );
    }

    case "moods":
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={400} size={110} family={f.display} weight={600}>
              {tx("recap.howItFelt")}
            </T>
            <T y={480} size={42} family={f.body} fill={RECAP_MUTED} weight={400}>
              {tx("recap.recapSlide.fromMoodsMemories", { total: slide.total })}
            </T>
          </g>
          {slide.moods.map((m, i) => {
            const y = 680 + i * 220;
            const u = ease(t, 0.5 + i * 0.18, 0.8);
            const barW = SLIDE_W - M * 2 - 200;
            return (
              <g key={m.mood} opacity={ease(t, 0.4 + i * 0.18, 0.3)}>
                <text x={M} y={y + 40} fontSize={120} fontFamily={f.flags}>
                  {m.mood}
                </text>
                <rect x={M + 190} y={y - 20} width={barW} height={28} rx={14} fill="#FFFFFF" fillOpacity={0.08} />
                <rect x={M + 190} y={y - 20} width={Math.max(14, (barW * m.pct * u) / 100)} height={28} rx={14} fill={i === 0 ? accent : RECAP_MUTED} />
                <T x={M + 190} y={y + 70} size={40} family={f.body} weight={500}>
                  {`${Math.round(m.pct * u)}%${moodLabel(m.mood) ? ` · ${moodLabel(m.mood)}` : ""}`}
                </T>
              </g>
            );
          })}
        </>
      );

    case "photos": {
      const list = slide.photos;
      const cols = list.length <= 4 ? 2 : 3;
      const gap = 14;
      const w = (SLIDE_W - M * 2 - gap * (cols - 1)) / cols;
      const h = w * 1.25;
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={400} size={110} family={f.display} weight={600}>
              {slide.total === 1 ? "1 photo" : `${int(countUp(slide.total, t, 0.2, 0.9))} photos`}
            </T>
          </g>
          {list.map((p, i) => {
            const x = M + (i % cols) * (w + gap);
            const y = 520 + Math.floor(i / cols) * (h + gap);
            if (y + h > SLIDE_H - 140) return null;
            const p0 = pop(t, 0.4 + i * 0.08);
            const last = i === list.length - 1 && slide.more > 0;
            return (
              <g key={p.id} opacity={p0.o} transform={`translate(${x + w / 2} ${y + h / 2}) scale(${(0.85 + 0.15 * p0.s).toFixed(3)}) translate(${-(x + w / 2)} ${-(y + h / 2)})`}>
                <Photo id={`${uid}g${i}`} photo={p} x={x} y={y} w={w} h={h} r={22} zoom={1 + 0.04 * clamp01(t / duration)} img={assets.img} />
                {last && (
                  <>
                    <rect x={x} y={y} width={w} height={h} rx={22} fill="#05070A" fillOpacity={0.6} />
                    <T x={x + w / 2} anchor="middle" y={y + h / 2 + 22} size={60} family={f.display} weight={600}>
                      {`+${slide.more}`}
                    </T>
                  </>
                )}
              </g>
            );
          })}
        </>
      );
    }

    case "money": {
      const rows = [
        ["Per day on the road", formatMoney(slide.perDay, slide.currency)],
        slide.city ? ["Most expensive city", `${slide.city.name} · ${formatMoney(slide.city.amount, slide.currency)}`] : null,
        slide.category ? ["Most went on", EXPENSE_CATEGORY_META[slide.category.category as ExpenseCategory]?.label ?? slide.category.category] : null,
      ].filter((r): r is string[] => Boolean(r));
      const total = formatMoney(Math.round(countUp(slide.total, t, 0.3, 1.3)), slide.currency);
      const finalLen = formatMoney(slide.total, slide.currency).length;
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={420} size={56} family={f.body} fill={RECAP_MUTED} weight={400}>
              {tx("recap.youSpent")}
            </T>
            <T y={620} size={finalLen > 10 ? 120 : finalLen > 7 ? 160 : 200} family={f.display} weight={600} fill={accent}>
              {total}
            </T>
          </g>
          {rows.map(([label, value], i) => (
            <g key={label} {...reveal(t, 2 + i, 0.4)}>
              <line x1={M} x2={SLIDE_W - M} y1={800 + i * 200} y2={800 + i * 200} stroke="#2A3440" strokeWidth={2} />
              <T y={870 + i * 200} size={40} family={f.body} fill={RECAP_MUTED} weight={400}>
                {label}
              </T>
              <T y={950 + i * 200} size={62} family={f.display}>
                {value}
              </T>
            </g>
          ))}
        </>
      );
    }

    case "badges": {
      const cols = slide.badges.length <= 2 ? slide.badges.length : slide.badges.length === 4 ? 2 : 3;
      const cell = (SLIDE_W - M * 2) / Math.max(1, cols);
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={400} size={110} family={f.display} weight={600}>
              {slide.badges.length === 1 ? tx("recap.recapSlide.badgeUnlocked") : tx("recap.recapSlide.badgesUnlocked")}
            </T>
          </g>
          {slide.badges.map((b, i) => {
            const cx = M + (i % cols) * cell + cell / 2;
            const cy = 700 + Math.floor(i / cols) * 470;
            const p = pop(t, 0.6 + i * 0.25);
            const ring = ease(t, 0.6 + i * 0.25, 0.8);
            const I = badgeIcon(b.id) ?? Award;
            return (
              <g key={b.id} opacity={p.o}>
                <g transform={`translate(${cx} ${cy}) scale(${p.s.toFixed(3)})`}>
                  <circle r={120} fill={accent} fillOpacity={0.15} />
                  <circle r={120} fill="none" stroke={accent} strokeWidth={8} pathLength={1} strokeDasharray="1 1" strokeDashoffset={(1 - ring).toFixed(4)} transform="rotate(-90)" />
                  <Icon icon={I} x={-56} y={-56} size={112} color={accent} />
                </g>
                {wrapText(b.title, 16, 2).map((line, j) => (
                  <T key={j} x={cx} anchor="middle" y={cy + 200 + j * 50} size={42} family={f.display} weight={600}>
                    {line}
                  </T>
                ))}
                {b.tierName && (
                  <T x={cx} anchor="middle" y={cy + 200 + wrapText(b.title, 16, 2).length * 50 + 6} size={34} family={f.body} fill={RECAP_MUTED} weight={400}>
                    {b.tierName}
                  </T>
                )}
              </g>
            );
          })}
        </>
      );
    }

    case "next":
    case "countdown": {
      const flags = slide.key === "next" ? slide.countries.map(countryFlag).join(" ") : "";
      const names = slide.key === "next" ? slide.countries.map(countryName).join(" · ") : "";
      return (
        <>
          {eyebrow(slide.key === "next" ? "Next up" : "Countdown")}
          {flags && (
            <g opacity={ease(t, 0.1, 0.5)}>
              <text x={M} y={560} fontSize={200} fontFamily={f.flags}>
                {flags}
              </text>
            </g>
          )}
          {wrapText(slide.title, 15, 2).map((line, i) => (
            <g key={i} {...reveal(t, i, 0.3)}>
              <T y={780 + i * 130} size={120} family={f.display} weight={600}>
                {line}
              </T>
            </g>
          ))}
          <g {...reveal(t, 2, 0.4)}>
            <T y={1060} size={48} family={f.body} fill={RECAP_MUTED} weight={400}>
              {[names, monthYear(slide.start)].filter(Boolean).join(" · ")}
            </T>
          </g>
          <g {...reveal(t, 3, 0.4)}>
            <T y={1460} size={300} family={f.display} weight={600} fill={accent}>
              {int(countUp(slide.daysToGo, t, 0.6, 1.2))}
            </T>
            <T y={1570} size={64} family={f.display}>
              {slide.daysToGo === 1 ? "day to go" : "days to go"}
            </T>
          </g>
        </>
      );
    }

    case "outro": {
      const tiles: [string, number | string][] = [
        [slide.countries === 1 ? "country" : "countries", slide.countries],
        [slide.cities === 1 ? "city" : "cities", slide.cities],
        [slide.days === 1 ? "day on the road" : "days on the road", slide.days],
        [`${distanceUnit()} travelled`, int(distValue(slide.km))],
        [slide.places === 1 ? "place" : "places", slide.places],
        [slide.photos === 1 ? "photo" : "photos", slide.photos],
      ];
      const shown = tiles.filter(([, v]) => v !== 0 && v !== "0");
      const tileW = (SLIDE_W - M * 2 - 24) / 2;
      return (
        <>
          <g {...reveal(t, 0)}>
            <T y={330} size={100} family={f.display} weight={600}>
              {tx("recap.yourYear", { year })}
            </T>
            <T y={420} size={46} family={f.body} fill={RECAP_MUTED} weight={400}>
              {tx("recap.thanksFor")}
            </T>
          </g>
          {shown.map(([label, value], i) => {
            const x = M + (i % 2) * (tileW + 24);
            const y = 540 + Math.floor(i / 2) * 290;
            return (
              <g key={label} {...reveal(t, 1 + i * 0.5, 0.2)}>
                <rect x={x} y={y} width={tileW} height={260} rx={36} fill="#FFFFFF" fillOpacity={0.06} />
                <T x={x + 40} y={y + 150} size={110} family={f.display} weight={600} fill={accent}>
                  {typeof value === "number" ? int(countUp(value, t, 0.4 + i * 0.1)) : value}
                </T>
                <T x={x + 40} y={y + 215} size={36} family={f.body} fill={RECAP_MUTED} weight={400}>
                  {label}
                </T>
              </g>
            );
          })}
          <g {...reveal(t, 5, 0.4)}>
            <T y={1760} size={72} family={f.display} weight={600}>
              {tx("recap.footer", { year })}
            </T>
          </g>
        </>
      );
    }

    // ---------- planning year ----------

    case "planCover": {
      const n = slide.photos.length;
      const h = n ? SLIDE_H / n : 0;
      return (
        <>
          {slide.photos.map((url, i) => (
            <g key={url} opacity={ease(t, i * 0.15, 0.8)}>
              <Photo id={`${uid}c${i}`} photo={{ url }} x={0} y={i * h} w={SLIDE_W} h={h} zoom={kb} img={assets.img} />
            </g>
          ))}
          {n > 0 && <Scrim id={`${uid}s`} from={0.3} to={0.95} />}
          {!n && (
            <g opacity={0.08 + 0.04 * ease(t, 0, 1)}>
              {Array.from({ length: 7 }, (_, i) => (
                <T key={i} x={-40 + (i % 2) * 120} y={300 + i * 250} size={300} family={f.display} weight={600} fill={RECAP_INK}>
                  {String(year)}
                </T>
              ))}
            </g>
          )}
          <g {...reveal(t, 0, 0.3)}>
            <T y={1300} size={340} family={f.display} weight={600} fill={accent}>
              {String(year)}
            </T>
          </g>
          <g {...reveal(t, 1, 0.3)}>
            <T y={1450} size={92} family={f.display} weight={500}>
              the year you
            </T>
            <T y={1560} size={92} family={f.display} weight={500}>
              planned
            </T>
          </g>
        </>
      );
    }

    case "tripsPlanned":
      return (
        <>
          {eyebrow(String(year))}
          <g {...reveal(t, 0)}>
            <T y={500} size={240} family={f.display} weight={600} fill={accent}>
              {int(countUp(slide.trips.length, t, 0.2, 0.8))}
            </T>
            <T y={600} size={64} family={f.display}>
              {slide.trips.length === 1 ? "trip planned" : "trips planned"}
            </T>
          </g>
          {slide.trips.slice(0, 6).map((trip, i) => {
            const y = 780 + i * 170;
            return (
              <g key={trip.id} {...reveal(t, 2 + i * 0.7, 0.2)}>
                <text x={M} y={y + 20} fontSize={64} fontFamily={f.flags}>
                  {trip.flags.slice(0, 3).join("")}
                </text>
                <T x={M + Math.min(3, Math.max(1, trip.flags.length)) * 84 + 16} y={y} size={54} family={f.display} weight={600}>
                  {wrapText(trip.title, 20, 1)[0]}
                </T>
                <T x={M + Math.min(3, Math.max(1, trip.flags.length)) * 84 + 16} y={y + 56} size={36} family={f.body} fill={RECAP_MUTED} weight={400}>
                  {trip.start ? `${fmtDate(trip.start, "dd MMM yyyy")}${trip.end ? ` – ${fmtDate(trip.end, "dd MMM yyyy")}` : ""}` : tx("recap.datesToBeSet")}
                </T>
              </g>
            );
          })}
        </>
      );

    case "plannedNumbers": {
      const rows: [string, number][] = [
        [slide.countries === 1 ? "country" : "countries", slide.countries],
        [slide.cities === 1 ? "city" : "cities", slide.cities],
        [slide.days === 1 ? "day" : "days", slide.days],
        [slide.places === 1 ? "place saved" : "places saved", slide.places],
      ];
      return (
        <>
          {eyebrow("Planned")}
          <g {...reveal(t, 0)}>
            <T y={360} size={90} family={f.display} weight={600}>
              {tx("recap.whatNextYearHolds", { year: year + 1 })}
            </T>
          </g>
          {rows.map(([label, value], i) => (
            <g key={label} {...reveal(t, 1 + i, 0.2)}>
              <T y={680 + i * 300} size={200} family={f.display} weight={600} fill={accent}>
                {int(countUp(value, t, 0.4 + i * 0.2))}
              </T>
              <T y={760 + i * 300} size={52} family={f.display}>
                {tx("places.day.planned", { hours: label })}
              </T>
            </g>
          ))}
        </>
      );
    }

    case "prep": {
      const rows: { value: string; label: string }[] = [];
      if (slide.bookings) rows.push({ value: int(countUp(slide.bookings, t, 0.4)), label: slide.bookings === 1 ? "booking made" : "bookings made" });
      if (slide.packingPct !== null) rows.push({ value: `${int(countUp(slide.packingPct, t, 0.5))}%`, label: "packed" });
      if (slide.docs) rows.push({ value: `${slide.docsReady}/${slide.docs}`, label: tx("recap.documentsReady") });
      return (
        <>
          {eyebrow("Preparation")}
          <g {...reveal(t, 0)}>
            <T y={400} size={110} family={f.display} weight={600}>
              {tx("recap.gettingReady")}
            </T>
          </g>
          {rows.map((r, i) => (
            <g key={r.label} {...reveal(t, 1 + i, 0.3)}>
              <T y={760 + i * 360} size={200} family={f.display} weight={600} fill={accent}>
                {r.value}
              </T>
              <T y={850 + i * 360} size={54} family={f.display}>
                {r.label}
              </T>
            </g>
          ))}
        </>
      );
    }

    case "planOutro":
      return (
        <>
          <g {...reveal(t, 0, 0.2)}>
            <T y={720} size={110} family={f.display} weight={600}>
              See you on
            </T>
            <T y={850} size={110} family={f.display} weight={600}>
              the road in
            </T>
          </g>
          <g {...reveal(t, 1, 0.3)}>
            <T y={1150} size={300} family={f.display} weight={600} fill={accent}>
              {String(slide.nextYear)}
            </T>
          </g>
          <g {...reveal(t, 2, 0.4)}>
            <T y={1300} size={44} family={f.body} fill={RECAP_MUTED} weight={400}>
              {[slide.trips === 1 ? "1 trip" : `${slide.trips} trips`, slide.countries === 1 ? "1 country" : `${slide.countries} countries`, slide.days === 1 ? "1 day" : `${slide.days} days`].join(" · ") + " planned"}
            </T>
          </g>
          <g {...reveal(t, 3, 0.4)}>
            <T y={1760} size={72} family={f.display} weight={600}>
              {tx("recap.footer", { year })}
            </T>
          </g>
        </>
      );
  }
}

const MAP_TOP_FADE = 400;

/** The main picture of a slide: what its accent colour and the blurred backdrop come from. */
export function slidePhoto(slide: RecapSlide): string | null {
  const pick = (p: RecapPhoto | null | undefined) => p?.thumbUrl ?? p?.url ?? null;
  switch (slide.key) {
    case "cover":
    case "photos":
    case "food":
      return pick(slide.photos[0]);
    case "topCity":
    case "memory":
      return pick(slide.photo);
    case "planCover":
      return slide.photos[0] ?? null;
    default:
      return null;
  }
}

/** One story slide. On screen and in every export it is this same SVG. */
export const RecapSlideSvg = forwardRef<SVGSVGElement, { slide: RecapSlide; story: RecapStory; t: number; duration: number; fonts: SlideFonts; accent: string; assets: SlideAssets; label: string; className?: string }>(function RecapSlideSvg(
  { slide, story, t, duration, fonts, accent, assets, label, className },
  ref,
) {
  const tx = useTranslations();
  const uid = `r${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg ref={ref} viewBox={`0 0 ${SLIDE_W} ${SLIDE_H}`} xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label={label}>
      <rect width={SLIDE_W} height={SLIDE_H} fill={slideBackground(slide.key)} />
      <Body slide={slide} story={story} t={t} duration={duration} f={fonts} accent={accent} assets={assets} uid={uid} />
      {slide.key !== "outro" && slide.key !== "planOutro" && (
        <T x={SLIDE_W - M} anchor="end" y={SLIDE_H - 72} size={30} family={fonts.body} fill={RECAP_MUTED} weight={500}>
          {tx("recap.footer", { year: story.year })}
        </T>
      )}
    </svg>
  );
});

/** A plain-text summary of a slide: read out by screen readers (aria-live) and used as its alt text. */
export function slideSummary(slide: RecapSlide, story: RecapStory): string {
  const y = story.year;
  const n = (count: number, one: string, many: string) => `${fmtNumber(count, 0)} ${count === 1 ? one : many}`;
  switch (slide.key) {
    case "cover":
      return `Your ${y} in travel.${slide.photos.length ? ` ${slide.photos.map((p) => p.caption).filter(Boolean).join(", ")}` : ""}`;
    case "numbers":
      return `${y} in numbers: ${n(slide.countries, "country", "countries")}, ${n(slide.cities, "city", "cities")}, ${n(slide.days, "day", "days")} on the road.`;
    case "map":
      return slide.dashed ? tr("recap.summaryMapPlanned", { places: slide.route.map((r) => r.name).join(", ") }) : tr("recap.summaryMap", { year: y, places: slide.route.map((r) => r.name).join(", ") });
    case "someday":
      return tr("recap.summarySomeday", { places: slide.route.map((r) => r.name).join(", ") });
    case "flags":
      return `${n(slide.countries.length, "country", "countries")}, ${slide.newCount} new: ${slide.countries.map((c) => c.name).join(", ")}.`;
    case "distance":
      return `${fmtDistance(slide.km, { digits: 0 })} travelled, ${slide.laps.toFixed(1)} times around the Earth. ${n(slide.flights, "flight", "flights")}, ${n(slide.trains, "train", "trains")}, about ${n(slide.transitHours, "hour", "hours")} in transit.`;
    case "flights":
      return `${n(slide.count, "flight", "flights")}: ${fmtDistance(slide.km, { digits: 0 })} and about ${n(slide.hours, "hour", "hours")} in the air.${slide.longest ? ` Longest: ${slide.longest.route}, ${fmtDistance(slide.longest.km, { digits: 0 })}.` : ""}${slide.topAirline ? ` Most flown airline: ${slide.topAirline.name}.` : ""}`;
    case "months":
      return `Your busiest month: ${MONTH_NAMES[slide.busiest]}, with ${n(slide.months[slide.busiest]!, "day", "days")} on the road.`;
    case "topCity":
      return `Your top city: ${slide.name}, ${n(slide.days, "day", "days")}${slide.places ? `, ${n(slide.places, "place", "places")} visited` : ""}.${slide.photo?.caption ? ` Photo: ${slide.photo.caption}.` : ""}`;
    case "food":
      return `${n(slide.count, "dish", "dishes")} tasted, from ${n(slide.cuisines.length, "cuisine", "cuisines")}: ${slide.cuisines.map(countryName).join(", ")}.${slide.favorites.length ? ` Five stars: ${slide.favorites.join(", ")}.` : ""}`;
    case "places":
      return `${n(slide.count, "place", "places")} visited: ${slide.categories.map((c) => `${c.count} ${categoryLabel(c.category).toLowerCase()}`).join(", ")}.${slide.favorites.length ? ` Favourites: ${slide.favorites.map((p) => p.name).join(", ")}.` : ""}`;
    case "firsts":
      return tr("recap.summaryFirsts", { items: slide.items.map(firstText).join(", ") });
    case "extremes":
      return [
        slide.coldest ? `Coldest day: ${fmtTemp(slide.coldest.tmin)} in ${slide.coldest.city}${slide.coldest.measured ? "" : " (typical)"}.` : "",
        slide.north ? `Northernmost: ${slide.north.city}.` : "",
        slide.farthest ? `Farthest from home: ${slide.farthest.city}, ${fmtDistance(slide.farthest.km, { digits: 0 })}.` : "",
      ].filter(Boolean).join(" ");
    case "memory":
      return `A memory${slide.city ? ` from ${slide.city}` : ""}, ${fmtDate(slide.date, "dd MMM yyyy")}: “${slide.excerpt}”${slide.photo?.caption ? ` Photo: ${slide.photo.caption}.` : ""}`;
    case "moods":
      return tr("recap.summaryMoods", { moods: slide.moods.map((m) => `${moodLabel(m.mood) ?? m.mood} ${m.pct}%`).join(", ") });
    case "photos":
      return `${n(slide.total, "photo", "photos")}: ${slide.photos.map((p) => p.caption).filter(Boolean).join(", ") || "your own photos"}.`;
    case "money":
      return tr("recap.summaryMoney", { total: formatMoney(slide.total, slide.currency), perDay: formatMoney(slide.perDay, slide.currency) });
    case "badges":
      return tr("recap.summaryBadges", { badges: slide.badges.map((b) => (b.tierName ? `${b.title} (${b.tierName})` : b.title)).join(", ") });
    case "next":
      return `Next up: ${slide.title}, ${monthYear(slide.start)}, ${n(slide.daysToGo, "day", "days")} to go.`;
    case "countdown":
      return `${n(slide.daysToGo, "day", "days")} until ${slide.title}.`;
    case "outro":
      return `Your ${y}: ${n(slide.countries, "country", "countries")}, ${n(slide.cities, "city", "cities")}, ${n(slide.days, "day", "days")}, ${fmtDistance(slide.km, { digits: 0 })}, ${n(slide.places, "place", "places")}, ${n(slide.photos, "photo", "photos")}. Atlas · ${y}.`;
    case "planCover":
      return tr("recap.summaryPlanCover", { year: y });
    case "tripsPlanned":
      return `${n(slide.trips.length, "trip", "trips")} planned: ${slide.trips.map((t) => t.title).join(", ")}.`;
    case "plannedNumbers":
      return `Planned: ${n(slide.countries, "country", "countries")}, ${n(slide.cities, "city", "cities")}, ${n(slide.days, "day", "days")}, ${n(slide.places, "place", "places")} saved.`;
    case "prep":
      return `Getting ready: ${n(slide.bookings, "booking", "bookings")}${slide.packingPct !== null ? `, ${slide.packingPct}% packed` : ""}${slide.docs ? `, ${slide.docsReady} of ${slide.docs} entry documents ready` : ""}.`;
    case "planOutro":
      return tr("recap.summaryPlanOutro", { year: slide.nextYear });
  }
}
