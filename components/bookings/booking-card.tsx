"use client";
import Link from "next/link";
import { ArrowRight, Clock, MapPin, Moon, MoreHorizontal, Paperclip, Pencil, Plane, Trash2 } from "lucide-react";
import type { Booking, BookingType } from "@/lib/types";
import { BOOKING_TYPE_META } from "@/lib/icons";
import { bookingFields, durationBetween, nightsBetween, type BookingLayout } from "@/lib/booking-fields";
import { fmtDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn, pluralize } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const STATUS_STYLE: Record<string, string> = {
  booked: "bg-visited-soft text-ink",
  pending: "bg-planned-soft text-ink",
  cancelled: "bg-danger-soft text-danger line-through",
};

const TONE: Record<BookingLayout, { chip: string; icon: string }> = {
  flight: { chip: "bg-accent-soft", icon: "text-accent" },
  journey: { chip: "bg-planned-soft", icon: "text-planned" },
  rental: { chip: "bg-planned-soft", icon: "text-planned" },
  stay: { chip: "bg-visited-soft", icon: "text-visited" },
  activity: { chip: "bg-wishlist-soft", icon: "text-wishlist" },
  generic: { chip: "bg-wishlist-soft", icon: "text-wishlist" },
};

const day = (iso: string | null | undefined, pattern = "dd MMM") => (iso ? fmtDate(iso.slice(0, 10), pattern) : null);
const time = (iso: string | null | undefined) => (iso && iso.length >= 16 ? iso.slice(11, 16) : null);
const when = (iso: string | null | undefined) => [day(iso), time(iso)].filter(Boolean).join(" · ");

export function BookingCard({
  booking: b,
  country,
  city,
  doc,
  baseCurrency,
  onEdit,
  onDelete,
}: {
  booking: Booking;
  country?: { name: string; flag: string };
  city?: { name: string };
  doc?: { id: string; title: string };
  baseCurrency: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const meta = BOOKING_TYPE_META[b.type as BookingType] ?? BOOKING_TYPE_META.other;
  const fields = bookingFields(b.type);
  const tone = TONE[fields.layout];
  const cancelled = b.status === "cancelled";
  const ticket = fields.layout === "flight" || fields.layout === "journey";

  return (
    <article className={cn("card relative flex h-full flex-col overflow-hidden", cancelled && "opacity-70")}>
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <header className="flex items-start gap-3">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl", tone.chip)}>
            <meta.icon className={cn("size-5", tone.icon)} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">{meta.label}</p>
            <h3 className="truncate font-display text-lg font-semibold">{b.title}</h3>
          </div>
          <span className={cn("rounded-full px-2 py-1 text-[11px] font-medium capitalize", STATUS_STYLE[b.status])}>{b.status}</span>
          <DropdownMenu>
            <DropdownMenuTrigger className="grid size-8 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label="Booking actions">
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil /> Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onSelect={onDelete}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <Body booking={b} layout={fields.layout} />
      </div>
      <Footer booking={b} country={country} city={city} doc={doc} baseCurrency={baseCurrency} refLabel={fields.layout === "flight" ? "PNR" : "Ref"} perforated={ticket} />
    </article>
  );
}

function Body({ booking: b, layout }: { booking: Booking; layout: BookingLayout }) {
  switch (layout) {
    case "flight":
      return <FlightBody booking={b} />;
    case "journey":
      return <JourneyBody booking={b} />;
    case "rental":
      return <RentalBody booking={b} />;
    case "stay":
      return <StayBody booking={b} />;
    case "activity":
      return <ActivityBody booking={b} />;
    default:
      return <GenericBody booking={b} />;
  }
}

/** Boarding pass: big airport codes with the plane flying between them. */
function FlightBody({ booking: b }: { booking: Booking }) {
  if (!b.from_label && !b.to_label && !b.start_at) return null;
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0">
        <p className="truncate font-display text-3xl font-semibold uppercase leading-none tracking-tight">{b.from_label || "—"}</p>
        <p className="num mt-1.5 text-sm font-medium">{time(b.start_at) ?? " "}</p>
        <p className="num text-xs text-muted">{day(b.start_at, "EEE dd MMM") ?? ""}</p>
      </div>
      <div className="flex min-w-10 flex-1 items-center gap-1.5 self-start pt-3 text-accent" aria-hidden>
        <span className="size-1.5 shrink-0 rounded-full bg-current" />
        <span className="h-px flex-1 border-t border-dashed border-current opacity-50" />
        <Plane className="size-4 shrink-0" />
        <span className="h-px flex-1 border-t border-dashed border-current opacity-50" />
        <span className="size-1.5 shrink-0 rounded-full border border-current" />
      </div>
      <div className="min-w-0 text-right">
        <p className="truncate font-display text-3xl font-semibold uppercase leading-none tracking-tight">{b.to_label || "—"}</p>
        <p className="num mt-1.5 text-sm font-medium">{time(b.end_at) ?? " "}</p>
        <p className="num text-xs text-muted">{day(b.end_at, "EEE dd MMM") ?? ""}</p>
      </div>
    </div>
  );
}

/** Train, bus, ferry: a two-stop timeline, departure above arrival. */
function JourneyBody({ booking: b }: { booking: Booking }) {
  if (!b.from_label && !b.to_label && !b.start_at) return null;
  const stops = [
    { label: b.from_label, at: b.start_at, first: true },
    { label: b.to_label, at: b.end_at, first: false },
  ];
  return (
    <ol className="relative flex flex-col gap-3 pl-6">
      <span aria-hidden className="absolute bottom-[0.85rem] left-[5px] top-[0.85rem] w-0.5 rounded-full bg-planned/40" />
      {stops.map((s) => (
        <li key={String(s.first)} className="relative flex items-baseline justify-between gap-3">
          <span aria-hidden className={cn("absolute -left-6 top-1.5 size-3 rounded-full border-2 border-planned", s.first ? "bg-planned" : "bg-surface")} />
          <span className="min-w-0 truncate font-display text-lg font-semibold">{s.label || "—"}</span>
          <span className="num shrink-0 text-right text-sm">
            <span className="font-semibold">{time(s.at) ?? ""}</span>
            {s.at ? <span className="ml-1.5 text-xs text-muted">{day(s.at, "EEE dd MMM")}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Car hire: pick-up and drop-off side by side, with the number of days. */
function RentalBody({ booking: b }: { booking: Booking }) {
  const days = nightsBetween(b.start_at, b.end_at);
  return (
    <div className="grid grid-cols-2 gap-2">
      {[
        { label: "Pick-up", place: b.from_label, at: b.start_at },
        { label: "Drop-off", place: b.to_label, at: b.end_at },
      ].map((p) => (
        <div key={p.label} className="min-w-0 rounded-xl bg-surface-2 px-3 py-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted">{p.label}</p>
          <p className="num mt-0.5 font-semibold">{when(p.at) || "—"}</p>
          {p.place ? (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted">
              <MapPin className="size-3 shrink-0" />
              <span className="truncate">{p.place}</span>
            </p>
          ) : null}
        </div>
      ))}
      {days ? <p className="col-span-2 text-xs text-muted">{pluralize(days, "day")} with the car</p> : null}
    </div>
  );
}

/** Hotel, hostel, apartment: check-in, nights, check-out, and where it is. */
function StayBody({ booking: b }: { booking: Booking }) {
  const nights = nightsBetween(b.start_at, b.end_at);
  if (!b.start_at && !b.end_at && !b.to_label) return null;
  return (
    <div className="flex flex-col gap-2.5">
      {(b.start_at || b.end_at) && (
        <div className="flex items-stretch rounded-xl bg-surface-2">
          <div className="min-w-0 flex-1 px-3 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">Check-in</p>
            <p className="num font-display text-lg font-semibold">{day(b.start_at, "EEE dd MMM") ?? "—"}</p>
            {time(b.start_at) && time(b.start_at) !== "00:00" ? <p className="num text-xs text-muted">from {time(b.start_at)}</p> : null}
          </div>
          <div className="flex shrink-0 flex-col items-center justify-center gap-0.5 border-x border-dashed border-border px-3 text-visited">
            <Moon className="size-4" />
            <span className="num text-xs font-semibold">{nights ? pluralize(nights, "night") : "—"}</span>
          </div>
          <div className="min-w-0 flex-1 px-3 py-2.5 text-right">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">Check-out</p>
            <p className="num font-display text-lg font-semibold">{day(b.end_at, "EEE dd MMM") ?? "—"}</p>
            {time(b.end_at) && time(b.end_at) !== "00:00" ? <p className="num text-xs text-muted">by {time(b.end_at)}</p> : null}
          </div>
        </div>
      )}
      {b.to_label ? (
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <MapPin className="size-3.5 shrink-0 text-visited" />
          <span className="truncate">{b.to_label}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Tour: a calendar tile with the time, how long it lasts, and where to meet. */
function ActivityBody({ booking: b }: { booking: Booking }) {
  if (!b.start_at && !b.from_label) return null;
  const length = durationBetween(b.start_at, b.end_at);
  const range = [time(b.start_at), time(b.end_at)].filter(Boolean).join(" – ");
  return (
    <div className="flex items-center gap-3">
      {b.start_at ? (
        <div className="flex w-14 shrink-0 flex-col items-center overflow-hidden rounded-xl border border-border text-center">
          <span className="w-full bg-wishlist py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">{day(b.start_at, "MMM")}</span>
          <span className="num py-1 font-display text-2xl font-semibold leading-none">{day(b.start_at, "d")}</span>
        </div>
      ) : null}
      <div className="min-w-0 flex-1 text-sm">
        {range ? (
          <p className="num flex items-center gap-1.5 font-semibold">
            <Clock className="size-3.5 text-wishlist" /> {range}
            {length ? <span className="font-normal text-muted">· {length}</span> : null}
          </p>
        ) : null}
        {b.from_label ? (
          <p className="mt-0.5 flex items-center gap-1.5 text-muted">
            <MapPin className="size-3.5 shrink-0 text-wishlist" />
            <span className="truncate">{b.from_label}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function GenericBody({ booking: b }: { booking: Booking }) {
  if (!b.from_label && !b.to_label && !b.start_at) return null;
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{b.from_label || when(b.start_at) || "—"}</p>
        {b.from_label ? <p className="num text-xs text-muted">{when(b.start_at)}</p> : null}
      </div>
      {(b.to_label || b.end_at) && (
        <>
          <ArrowRight className="size-4 shrink-0 text-muted" />
          <div className="min-w-0 flex-1 text-right">
            <p className="truncate font-semibold">{b.to_label || when(b.end_at)}</p>
            {b.to_label ? <p className="num text-xs text-muted">{when(b.end_at)}</p> : null}
          </div>
        </>
      )}
    </div>
  );
}

function Footer({
  booking: b,
  country,
  city,
  doc,
  baseCurrency,
  refLabel,
  perforated,
}: {
  booking: Booking;
  country?: { name: string; flag: string };
  city?: { name: string };
  doc?: { id: string; title: string };
  baseCurrency: string;
  refLabel: string;
  perforated: boolean;
}) {
  const place = [country ? `${country.flag} ${country.name}` : null, city?.name].filter(Boolean).join(" · ");
  if (!b.confirmation_no && b.cost == null && !place && !doc) return null;
  return (
    <div className={cn("relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-5", perforated ? "border-t border-dashed border-border bg-surface-2/60" : "pt-0")}>
      {perforated ? (
        <>
          {/* Ticket notches where the stub tears off. */}
          <span aria-hidden className="absolute -left-2 -top-2 size-4 rounded-full border border-border bg-bg" />
          <span aria-hidden className="absolute -right-2 -top-2 size-4 rounded-full border border-border bg-bg" />
        </>
      ) : null}
      {b.confirmation_no && (
        <span className="font-mono text-[13px]">
          <span className="text-muted">{refLabel} </span>
          {b.confirmation_no}
        </span>
      )}
      {b.cost != null && <span className="num text-muted">{formatMoney(Number(b.cost), b.currency ?? baseCurrency)}</span>}
      {place && <span className="text-muted">{place}</span>}
      {doc && (
        <Link href={`/documents?open=${doc.id}`} className="inline-flex items-center gap-1 text-accent hover:underline">
          <Paperclip className="size-3.5" /> {doc.title}
        </Link>
      )}
    </div>
  );
}
