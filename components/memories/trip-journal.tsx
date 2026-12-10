import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { fmtDate, fmtRange } from "@/lib/dates";
import type { MemoryVM } from "@/lib/data";
import { coverFirst, moodLabel } from "@/lib/memory-checks";
import { JOURNAL_PHOTOS, JOURNAL_SIZES, journalPhotos, type JournalOptions } from "@/lib/journal";
import { weatherOf, weatherText } from "@/lib/memory-view";
import { PAPER_PALETTE, routeMapPaths, type RoutePoint } from "@/lib/route-map";
import { cn, gradientFor, pluralWord } from "@/lib/utils";
import { Markdown } from "@/components/common/markdown";
import { PrintButton } from "@/components/trips/print-button";
import { Button } from "@/components/ui/button";
import { Emoji } from "@/components/common/emoji";

export type JournalEntry = { memory: MemoryVM; dayNumber: number | null; city: string | null };

const ink = "text-[#15181E]";
const muted = "text-[#61656e]";

/** 1 photo full width, 2 side by side, 3 as one large and two small, 4 as a grid. Captions under each. */
function PhotoSet({ photos }: { photos: MemoryVM["photos"] }) {
  if (!photos.length) return null;
  const layout = ["", "grid-cols-1", "grid-cols-2", "grid-cols-2", "grid-cols-2"][photos.length]!;
  return (
    <div className={cn("mt-3 grid gap-2", layout)}>
      {photos.map((p, i) => (
        <figure key={p.id} className={cn("print-break", photos.length === 3 && i === 0 && "col-span-2")}>
          <div className={cn("overflow-hidden rounded-md bg-[#F1EEE8]", photos.length === 1 ? "aspect-[3/2]" : photos.length === 3 && i === 0 ? "aspect-[16/9]" : "aspect-[4/3]")}>
            {(p.medium_url ?? p.url ?? p.thumb_url) && <img src={(p.url ?? p.medium_url ?? p.thumb_url)!} alt={p.caption ?? ""} className="size-full object-cover" />}
          </div>
          {p.caption && <figcaption className={`mt-1 text-[11px] leading-snug ${muted}`}>{p.caption}</figcaption>}
        </figure>
      ))}
    </div>
  );
}

/**
 * The trip journal as a printable photo book: cover, route map, the memories in date order, and a closing
 * page of numbers. Always on light paper; the page on screen is laid out at the printed size, so the
 * preview is the export.
 */
export function TripJournal({
  trip,
  coverUrl,
  entries,
  points,
  codes,
  stats,
  options,
}: {
  trip: { id: string; title: string; description: string | null; start_date: string | null; end_date: string | null };
  coverUrl: string | null;
  entries: JournalEntry[];
  points: RoutePoint[];
  codes: string[];
  stats: { countries: number; cities: number; days: number; km: number };
  options: JournalOptions;
}) {
  const size = JOURNAL_SIZES[options.size];
  const map = routeMapPaths(1000, 700, points, codes);
  const href = (o: Partial<JournalOptions>) => {
    const next = { ...options, ...o };
    return `/trips/${trip.id}/journal?photos=${next.photos}&size=${next.size}`;
  };
  const page = "journal-page mx-auto bg-white shadow-card print:shadow-none [print-color-adjust:exact]";
  const pageStyle = { width: size.width, minHeight: size.height, padding: size.margin };

  return (
    <div className="flex flex-col gap-6 pb-16">
      <style>{`@media print { @page { size: ${options.size}; margin: 0 } .journal-page { width: auto !important; min-height: ${size.height} !important; break-after: page; margin: 0 !important } }`}</style>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" asChild>
          <Link href={`/trips/${trip.id}`}>
            <ArrowLeft /> Back to trip
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted">Photos</span>
          <div className="inline-flex rounded-[10px] border border-border bg-surface p-0.5" role="radiogroup" aria-label="Photos">
            {JOURNAL_PHOTOS.map((p) => (
              <Link key={p.value} href={href({ photos: p.value })} role="radio" aria-checked={options.photos === p.value} className={cn("rounded-[8px] px-3 py-1 text-[13px] font-medium text-muted", options.photos === p.value && "bg-ink text-bg")}>
                {p.label}
              </Link>
            ))}
          </div>
          <span className="text-muted">Paper</span>
          <div className="inline-flex rounded-[10px] border border-border bg-surface p-0.5" role="radiogroup" aria-label="Paper size">
            {(Object.keys(JOURNAL_SIZES) as JournalOptions["size"][]).map((s) => (
              <Link key={s} href={href({ size: s })} role="radio" aria-checked={options.size === s} className={cn("rounded-[8px] px-3 py-1 text-[13px] font-medium text-muted", options.size === s && "bg-ink text-bg")}>
                {s}
              </Link>
            ))}
          </div>
          <PrintButton />
        </div>
      </div>
      <p className="no-print -mt-3 text-xs text-muted">Choose &ldquo;Save as PDF&rdquo; as the printer. Turn on &ldquo;Background graphics&rdquo; for the map colours.</p>

      {/* Cover */}
      <section className={cn(page, ink, "flex flex-col")} style={pageStyle} aria-label="Cover">
        <div className="relative flex-1 overflow-hidden rounded-lg" style={{ background: gradientFor(trip.title), minHeight: "55%" }}>
          {coverUrl && <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" />}
        </div>
        <p className={`mt-8 text-xs uppercase tracking-[0.25em] ${muted}`}>{APP_NAME} · Travel journal</p>
        <h1 className="mt-2 font-display text-[40px] font-semibold leading-tight [overflow-wrap:anywhere]">{trip.title}</h1>
        <p className={`mt-1 text-base ${muted}`}>{fmtRange(trip.start_date, trip.end_date)}</p>
        {trip.description && <p className="mt-4 max-w-prose text-sm">{trip.description}</p>}
      </section>

      {/* Route map */}
      {points.length > 0 && (
        <section className={cn(page, ink)} style={pageStyle} aria-label="Route">
          <h2 className="font-display text-2xl font-semibold">The route</h2>
          <p className={`text-sm ${muted}`}>{points.map((p) => p.name).join(" → ")}</p>
          <svg viewBox="0 0 1000 700" className="mt-5 w-full rounded-lg" role="img" aria-label={`Route map: ${points.map((p) => p.name).join(", ")}`}>
            <rect width="1000" height="700" fill={PAPER_PALETTE.ocean} />
            {map.countries.map((c, i) => (
              <path key={`${c.id}-${i}`} d={c.d} fill={c.visited ? PAPER_PALETTE.visited : PAPER_PALETTE.land} stroke={PAPER_PALETTE.landStroke} strokeWidth={0.8} />
            ))}
            {map.line && <path d={map.line} fill="none" stroke={PAPER_PALETTE.route} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />}
            {map.dots.map((d, i) => (
              <g key={`${d.name}-${i}`}>
                <circle cx={d.x} cy={d.y} r={6} fill={PAPER_PALETTE.dot} stroke="#fff" strokeWidth={2} />
                <text x={d.x + 11} y={d.y + 5} fontSize={18} fontWeight={600} fill={PAPER_PALETTE.label} stroke="#fff" strokeWidth={4} paintOrder="stroke">
                  {d.name}
                </text>
              </g>
            ))}
          </svg>
        </section>
      )}

      {/* Memories, in date order */}
      <section className={cn(page, ink)} style={pageStyle} aria-label="Memories">
        {!entries.length && <p className={muted}>No memories on this trip yet.</p>}
        {entries.map(({ memory: m, dayNumber, city }, i) => {
          const weather = weatherOf(m.weather);
          const mood = moodLabel(m.mood);
          const photos = journalPhotos(coverFirst(m.photos, m.cover_photo_id), options.photos);
          const newDay = i === 0 || entries[i - 1]!.memory.date !== m.date;
          return (
            <article key={m.id} className={cn("print-break", i > 0 && "mt-8 border-t border-[#E7E1D6] pt-6")}>
              {newDay && <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${muted}`}>{[dayNumber ? `Day ${dayNumber}` : null, city, fmtDate(m.date, "EEEE, d MMMM yyyy")].filter(Boolean).join(" · ")}</p>}
              {m.title && <h3 className="mt-1 font-display text-[22px] font-semibold leading-snug">{m.title}</h3>}
              {(m.mood || weather) && (
                <p className={`mt-0.5 flex items-center gap-1 text-xs ${muted}`}>
                  {m.mood ? <Emoji emoji={m.mood} label={mood ?? "Mood"} className="text-sm" /> : null}
                  {[mood, weather ? weatherText(weather) : null].filter(Boolean).join(" · ")}
                </p>
              )}
              {m.body && <Markdown className="mt-2 text-[13px] leading-relaxed [&_*]:!text-[#15181E]">{m.body}</Markdown>}
              <PhotoSet photos={photos} />
            </article>
          );
        })}
      </section>

      {/* Closing stats */}
      <section className={cn(page, ink, "flex flex-col justify-center")} style={pageStyle} aria-label="In numbers">
        <h2 className="font-display text-3xl font-semibold">{trip.title} in numbers</h2>
        <dl className="mt-8 grid grid-cols-2 gap-6">
          {([
            [pluralWord(stats.countries, "country", "countries"), stats.countries],
            [pluralWord(stats.cities, "city", "cities"), stats.cities],
            [pluralWord(stats.days, "day"), stats.days],
            ["km, roughly", Math.round(stats.km)],
            [pluralWord(entries.length, "memory", "memories"), entries.length],
            [pluralWord(entries.reduce((n, e) => n + e.memory.photos.length, 0), "photo"), entries.reduce((n, e) => n + e.memory.photos.length, 0)],
          ] as const).map(([label, value]) => (
            <div key={String(label)} className="border-t-2 border-[#15181E] pt-2">
              <dt className={`text-sm ${muted}`}>{label}</dt>
              <dd className="num font-display text-[40px] font-semibold leading-none">{Number(value).toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
