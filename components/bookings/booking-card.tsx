"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { AlertTriangle, ArrowRight, CalendarPlus, Clock, Copy, CopyPlus, MapPin, Moon, MoreHorizontal, Navigation, Paperclip, Pencil, Plane, PlaneTakeoff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { BookingType } from "@/lib/types";
import { BOOKING_TYPE_META } from "@/lib/icons";
import { bookingFields, nightsBetween, type BookingLayout } from "@/lib/booking-fields";
import { BOOKING_STATUS_META, bookingGroup, extrasOf, PAYMENT_STATUS_META } from "@/lib/booking-model";
import { clock, dayShift, fmtMinutes, spanMinutes, timeCheck, zoneLabel } from "@/lib/booking-time";
import { bookingIcs, cancelState, directionsUrl, icsFileName, paymentDue } from "@/lib/booking-actions";
import { checkInLink } from "@/lib/airlines";
import { codeInLabel, shortAirportName } from "@/lib/airports";
import type { BookingView } from "@/lib/booking-view";
import type { JetLagBadge } from "@/lib/jetlag-legs";
import { fmtDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";

const STATUS_STYLE: Record<string, string> = {
  booked: "bg-visited-soft text-ink",
  pending: "bg-planned-soft text-ink",
  cancelled: "bg-danger-soft text-danger",
};

const PAYMENT_STYLE: Record<string, string> = {
  paid: "bg-visited-soft text-ink",
  deposit: "bg-planned-soft text-ink",
  pay_at_property: "bg-wishlist-soft text-ink",
  not_paid: "bg-surface-2 text-muted",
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
const when = (iso: string | null | undefined) => [day(iso), clock(iso)].filter(Boolean).join(" · ");

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error(tr("bookings.card.copyFailed"));
  }
}

export function downloadIcs(v: BookingView) {
  const blob = new Blob([bookingIcs(v.booking, v.zones)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = icsFileName(v.booking.title);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type CardActions = {
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAttachments: () => void;
};

/** The links and actions every booking has, for the card's menu, its icon row and the table. */
export function bookingLinks(v: BookingView) {
  const b = v.booking;
  const x = extrasOf(b);
  return {
    pnr: b.confirmation_no,
    checkIn: b.type === "flight" ? checkInLink(x.details.carrier ?? b.title, x.details.number) : null,
    directions: directionsUrl(b),
  };
}

export function BookingCard({ view: v, baseCurrency, now, jetlag, ...actions }: { view: BookingView; baseCurrency: string; now: Date; jetlag?: JetLagBadge } & CardActions) {
  const t = useTranslations();
  const b = v.booking;
  const x = extrasOf(b);
  const meta = BOOKING_TYPE_META[b.type as BookingType] ?? BOOKING_TYPE_META.other;
  const fields = bookingFields(b.type);
  const tone = TONE[fields.layout];
  const cancelled = b.status === "cancelled";
  const ticket = fields.layout === "flight" || fields.layout === "journey";
  const transport = bookingGroup(b.type) === "transport";
  const minutes = transport ? spanMinutes(b.start_at, v.zones.start, b.end_at, v.zones.end) : null;
  const check = transport ? timeCheck({ type: b.type, minutes, expected: v.expected }) : null;
  const where = [transport && v.fromCity && v.fromCity !== v.place.city ? v.fromCity : null, [v.place.flag, v.place.city ?? v.place.country].filter(Boolean).join(" ")].filter(Boolean).join(" → ");
  const links = bookingLinks(v);

  return (
    <article className={cn("card relative flex h-full flex-col overflow-hidden", cancelled && "opacity-60")} aria-label={b.title}>
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <header className="flex items-start gap-3">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl", tone.chip)}>
            <meta.icon className={cn("size-5", tone.icon)} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-muted">
              <span className="uppercase tracking-wider">{meta.label}</span>
              {where ? <span> · {where}</span> : null}
            </p>
            <h3 className={cn("truncate font-display text-lg font-semibold", cancelled && "line-through")}>{b.title}</h3>
          </div>
          <CardMenu view={v} links={links} {...actions} />
        </header>
        <Chips view={v} now={now} baseCurrency={baseCurrency} jetlag={jetlag} />
        <div className={cn(cancelled && "line-through decoration-muted")}>
          <Body view={v} layout={fields.layout} minutes={minutes} />
        </div>
        {check && !cancelled ? (
          <p className="flex items-center gap-1.5 rounded-lg bg-planned-soft px-2.5 py-1.5 text-xs font-medium">
            <AlertTriangle className="size-3.5 shrink-0 text-planned" /> {check.text}
          </p>
        ) : null}
        {x.notes ? <p className="line-clamp-2 whitespace-pre-wrap text-xs text-muted">{x.notes}</p> : null}
      </div>
      <Footer view={v} baseCurrency={baseCurrency} refLabel={fields.layout === "flight" ? "PNR" : t("bookings.ref")} perforated={ticket} links={links} {...actions} />
    </article>
  );
}

function CardMenu({ view: v, links, onEdit, onDuplicate, onDelete, onAttachments }: { view: BookingView; links: ReturnType<typeof bookingLinks> } & CardActions) {
  const t = useTranslations();
  const n = v.attachments.length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={t("bookings.actions")}>
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {links.pnr ? (
          <DropdownMenuItem onSelect={() => void copyText(links.pnr!, tr("bookings.card.copied", { reference: links.pnr! }))}>
            <Copy /> {t("bookings.card.copyReference")}
          </DropdownMenuItem>
        ) : null}
        {links.checkIn ? (
          <DropdownMenuItem asChild>
            <a href={links.checkIn.url} target="_blank" rel="noopener noreferrer">
              <PlaneTakeoff /> {links.checkIn.known ? t("bookings.card.onlineCheckIn") : t("bookings.card.searchCheckIn")}
            </a>
          </DropdownMenuItem>
        ) : null}
        {links.directions ? (
          <DropdownMenuItem asChild>
            <a href={links.directions} target="_blank" rel="noopener noreferrer">
              <Navigation /> {t("bookings.card.directions")}
            </a>
          </DropdownMenuItem>
        ) : null}
        {v.booking.start_at || v.booking.end_at ? (
          <DropdownMenuItem onSelect={() => downloadIcs(v)}>
            <CalendarPlus /> {t("bookings.card.addToCalendar")}
          </DropdownMenuItem>
        ) : null}
        {n ? (
          <DropdownMenuItem onSelect={onAttachments}>
            <Paperclip /> {n === 1 ? t("bookings.card.openAttachment") : t("bookings.bookingCard.openAttachments", { n })}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil /> {t("common.edit")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDuplicate}>
          <CopyPlus /> {bookingGroup(v.booking.type) === "transport" ? t("bookings.card.duplicateAsReturn") : t("trips.menu.duplicate")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={onDelete}>
          <Trash2 /> {t("bookings.flights.detail.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Booking status, payment status, free cancellation, what's still due, and a guessed zone. */
function Chips({ view: v, now, baseCurrency, jetlag }: { view: BookingView; now: Date; baseCurrency: string; jetlag?: JetLagBadge }) {
  const t = useTranslations();
  const b = v.booking;
  const x = extrasOf(b);
  const status = BOOKING_STATUS_META[b.status as keyof typeof BOOKING_STATUS_META] ?? BOOKING_STATUS_META.booked;
  const pay = PAYMENT_STATUS_META[x.paymentStatus];
  const cancel = cancelState(b, v.zones, now);
  const due = paymentDue(b);
  const chip = "inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium";
  return (
    <div className="-mt-1 flex flex-wrap gap-1.5">
      <Tooltip content={status.tip}>
        <span tabIndex={0} className={cn(chip, STATUS_STYLE[b.status])}>
          {status.label}
        </span>
      </Tooltip>
      {b.status !== "cancelled" ? (
        <Tooltip content={pay.tip}>
          <span tabIndex={0} className={cn(chip, PAYMENT_STYLE[x.paymentStatus])}>
            {pay.label}
          </span>
        </Tooltip>
      ) : null}
      {cancel ? (
        <Tooltip content={cancel.tone === "expired" ? t("bookings.card.freeCancelEndedTip", { date: fmtDate(cancel.until.slice(0, 10), "dd MMM"), time: cancel.until.slice(11, 16) }) : t("bookings.card.freeCancelUntilTip", { date: fmtDate(cancel.until.slice(0, 10), "dd MMM"), time: cancel.until.slice(11, 16) })}>
          <span tabIndex={0} className={cn(chip, cancel.tone === "expired" ? "bg-surface-2 text-muted" : cancel.tone === "soon" ? "bg-planned text-white" : "bg-visited-soft text-ink")}>
            {cancel.tone === "expired" ? t("bookings.card.nonRefundable") : t("bookings.card.freeCancelUntil", { date: fmtDate(cancel.until.slice(0, 10), "d MMM") })}
          </span>
        </Tooltip>
      ) : null}
      {due && (due.amount || due.due) ? (
        <span className={cn(chip, "bg-planned-soft text-ink")}>
          {[due.amount ? formatMoney(due.amount, due.currency ?? baseCurrency) : null, due.due ? `due on ${fmtDate(due.due, "d MMM")}` : "due"].filter(Boolean).join(" ")}
        </span>
      ) : null}
      {jetlag && b.status !== "cancelled" ? (
        <a href={`/trips/${b.trip_id}#jetlag`} className={cn(chip, "bg-accent-soft text-ink hover:bg-accent/20")}>
          <Moon className="size-3" aria-hidden /> {t("jetlag.badge", { hours: jetlag.hours, direction: jetlag.direction })}
        </a>
      ) : null}
      {v.zones.guessed && bookingGroup(b.type) === "transport" && (b.start_at || b.end_at) ? (
        <Tooltip content={t("bookings.card.zoneGuessedTip")}>
          <span tabIndex={0} className={cn(chip, "border border-dashed border-border text-muted")}>
            {t("bookings.card.zoneGuessed")}
          </span>
        </Tooltip>
      ) : null}
    </div>
  );
}

function Body({ view: v, layout, minutes }: { view: BookingView; layout: BookingLayout; minutes: number | null }) {
  switch (layout) {
    case "flight":
      return <FlightBody view={v} minutes={minutes} />;
    case "journey":
      return <JourneyBody view={v} minutes={minutes} />;
    case "rental":
      return <RentalBody view={v} />;
    case "stay":
      return <StayBody view={v} />;
    case "activity":
      return <ActivityBody view={v} />;
    default:
      return <GenericBody view={v} />;
  }
}

/** "+1" next to an arrival on a later local day. */
function Shift({ n }: { n: number }) {
  const t = useTranslations();
  if (!n) return null;
  return (
    <sup className="ml-0.5 text-[10px] font-semibold text-accent" title={n > 0 ? t("bookings.bookingCard.arrivesLaterLocalTime", { days: tr("units.days", { count: n }) }) : t("bookings.bookingCard.arrivesEarlierLocalTime", { days: tr("units.days", { count: -n }) })}>
      {n > 0 ? `+${n}` : n}
    </sup>
  );
}

const Zone = ({ tz }: { tz: string | null }) => (tz ? <p className="truncate text-[11px] text-muted">{zoneLabel(tz)}</p> : null);

/** Boarding pass: big airport codes, local times with their zones, and the real duration between them. */
/** A flight end: the airport code in large type, and the airport or place in small type under it. */
function flightEnd(label: string | null, saved: { code?: string | null; name?: string | null; city?: string | null } | null | undefined) {
  const code = saved?.code ?? codeInLabel(label);
  if (!code) return { big: label || "—", small: null };
  const rest = saved?.name ? shortAirportName(saved.name) : (label ?? "").replace(code, "").replace(/^[\s·,()-]+|[\s·,()-]+$/g, "");
  return { big: code, small: rest || saved?.city || null };
}

function FlightBody({ view: v, minutes }: { view: BookingView; minutes: number | null }) {
  const b = v.booking;
  const details = extrasOf(b).details;
  const from = flightEnd(b.from_label, details.from);
  const to = flightEnd(b.to_label, details.to);
  if (!b.from_label && !b.to_label && !b.start_at) return null;
  const shift = dayShift(b.start_at, b.end_at);
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0">
        <p className="truncate font-display text-3xl font-semibold uppercase leading-none tracking-tight">{from.big}</p>
        {from.small ? <p className="truncate text-xs text-muted">{from.small}</p> : null}
        <p className="num mt-1.5 text-sm font-medium">{clock(b.start_at) ?? " "}</p>
        <p className="num text-xs text-muted">{day(b.start_at, "EEE dd MMM") ?? ""}</p>
        <Zone tz={b.start_at ? v.zones.start : null} />
      </div>
      <div className="flex min-w-10 flex-1 flex-col items-center gap-1 pt-1.5">
        <span className="num text-[11px] font-medium text-muted">{minutes != null && minutes > 0 ? fmtMinutes(minutes) : " "}</span>
        <div className="flex w-full items-center gap-1.5 text-accent" aria-hidden>
          <span className="size-1.5 shrink-0 rounded-full bg-current" />
          <span className="h-px flex-1 border-t border-dashed border-current opacity-50" />
          <Plane className="size-4 shrink-0" />
          <span className="h-px flex-1 border-t border-dashed border-current opacity-50" />
          <span className="size-1.5 shrink-0 rounded-full border border-current" />
        </div>
      </div>
      <div className="min-w-0 text-right">
        <p className="truncate font-display text-3xl font-semibold uppercase leading-none tracking-tight">{to.big}</p>
        {to.small ? <p className="truncate text-xs text-muted">{to.small}</p> : null}
        <p className="num mt-1.5 text-sm font-medium">
          {clock(b.end_at) ?? " "}
          <Shift n={shift} />
        </p>
        <p className="num text-xs text-muted">{day(b.end_at, "EEE dd MMM") ?? ""}</p>
        <Zone tz={b.end_at ? v.zones.end : null} />
      </div>
    </div>
  );
}

/** Train, bus, ferry: a two-stop timeline, departure above arrival, each with its zone. */
function JourneyBody({ view: v, minutes }: { view: BookingView; minutes: number | null }) {
  const b = v.booking;
  if (!b.from_label && !b.to_label && !b.start_at) return null;
  const shift = dayShift(b.start_at, b.end_at);
  const stops = [
    { label: b.from_label, at: b.start_at, tz: v.zones.start, first: true },
    { label: b.to_label, at: b.end_at, tz: v.zones.end, first: false },
  ];
  return (
    <div>
      <ol className="relative flex flex-col gap-3 pl-6">
        <span aria-hidden className="absolute bottom-[0.85rem] left-[5px] top-[0.85rem] w-0.5 rounded-full bg-planned/40" />
        {stops.map((s) => (
          <li key={String(s.first)} className="relative flex items-baseline justify-between gap-3">
            <span aria-hidden className={cn("absolute -left-6 top-1.5 size-3 rounded-full border-2 border-planned", s.first ? "bg-planned" : "bg-surface")} />
            <span className="min-w-0 truncate font-display text-lg font-semibold">{s.label || "—"}</span>
            <span className="num shrink-0 text-right text-sm">
              <span className="font-semibold">{clock(s.at) ?? ""}</span>
              {!s.first ? <Shift n={shift} /> : null}
              {s.at ? <span className="ml-1.5 text-xs text-muted">{day(s.at, "EEE dd MMM")}</span> : null}
              {s.at && s.tz ? <span className="block text-[11px] text-muted">{zoneLabel(s.tz)}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      {minutes != null && minutes > 0 ? (
        <p className="num mt-2 flex items-center gap-1.5 text-xs text-muted">
          <Clock className="size-3.5" /> {fmtMinutes(minutes)}
        </p>
      ) : null}
    </div>
  );
}

/** Car hire: pick-up and drop-off side by side, with the number of days. */
function RentalBody({ view: v }: { view: BookingView }) {
  const t = useTranslations();
  const b = v.booking;
  const days = nightsBetween(b.start_at, b.end_at);
  return (
    <div className="grid grid-cols-2 gap-2">
      {[
        { label: t("bookings.pickUp"), place: b.from_label, at: b.start_at, tz: v.zones.start },
        { label: t("bookings.dropOff"), place: b.to_label, at: b.end_at, tz: v.zones.end },
      ].map((p) => (
        <div key={p.label} className="min-w-0 rounded-xl bg-surface-2 px-3 py-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted">{p.label}</p>
          <p className="num mt-0.5 font-semibold">{when(p.at) || "—"}</p>
          {p.at && p.tz ? <p className="text-[11px] text-muted">{zoneLabel(p.tz)}</p> : null}
          {p.place ? (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted">
              <MapPin className="size-3 shrink-0" />
              <span className="truncate">{p.place}</span>
            </p>
          ) : null}
        </div>
      ))}
      {days ? <p className="col-span-2 text-xs text-muted">{tr("bookings.daysWithCar", { count: days })}</p> : null}
    </div>
  );
}

/** Hotel, hostel, apartment: check-in, nights, check-out, and where it is. */
function StayBody({ view: v }: { view: BookingView }) {
  const t = useTranslations();
  const b = v.booking;
  const x = extrasOf(b);
  const nights = nightsBetween(b.start_at, b.end_at);
  if (!b.start_at && !b.end_at && !b.to_label) return null;
  const extra = [x.details.room_type, x.details.breakfast ? tr("bookings.card.breakfastIncluded") : x.details.breakfast === false ? tr("bookings.card.noBreakfast") : null, x.details.guests ? tr("units.guests", { count: x.details.guests }) : null].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-2.5">
      {(b.start_at || b.end_at) && (
        <div className="flex items-stretch rounded-xl bg-surface-2">
          <div className="min-w-0 flex-1 px-3 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">{t("bookings.checkIn")}</p>
            <p className="num font-display text-lg font-semibold">{day(b.start_at, "EEE dd MMM") ?? "—"}</p>
            {clock(b.start_at) && clock(b.start_at) !== "00:00" ? <p className="num text-xs text-muted">{tr("bookings.fromTime", { time: clock(b.start_at) ?? "" })}</p> : null}
          </div>
          <div className="flex shrink-0 flex-col items-center justify-center gap-0.5 border-x border-dashed border-border px-3 text-visited">
            <Moon className="size-4" />
            <span className="num text-xs font-semibold">{nights ? tr("units.nights", { count: nights }) : "—"}</span>
          </div>
          <div className="min-w-0 flex-1 px-3 py-2.5 text-right">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">{t("bookings.checkOut")}</p>
            <p className="num font-display text-lg font-semibold">{day(b.end_at, "EEE dd MMM") ?? "—"}</p>
            {clock(b.end_at) && clock(b.end_at) !== "00:00" ? <p className="num text-xs text-muted">{tr("bookings.byTime", { time: clock(b.end_at) ?? "" })}</p> : null}
          </div>
        </div>
      )}
      {b.to_label ? (
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <MapPin className="size-3.5 shrink-0 text-visited" />
          <span className="truncate">{b.to_label}</span>
        </p>
      ) : null}
      {extra ? <p className="text-xs text-muted">{extra}</p> : null}
    </div>
  );
}

/** Tour: a calendar tile with the time, how long it lasts, and where to meet. */
function ActivityBody({ view: v }: { view: BookingView }) {
  const b = v.booking;
  if (!b.start_at && !b.from_label) return null;
  const mins = spanMinutes(b.start_at, v.zones.start, b.end_at, v.zones.end);
  const range = [clock(b.start_at), clock(b.end_at)].filter(Boolean).join(" – ");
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
            {mins && mins > 0 ? <span className="font-normal text-muted">· {fmtMinutes(mins)}</span> : null}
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

function GenericBody({ view: v }: { view: BookingView }) {
  const b = v.booking;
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

/** "₽28,000 · ≈ AZN 520", with the rate's date in a tooltip. */
export function CostText({ view: v, baseCurrency, className }: { view: BookingView; baseCurrency: string; className?: string }) {
  const b = v.booking;
  if (b.cost == null) return null;
  const own = formatMoney(Number(b.cost), b.currency ?? baseCurrency);
  if (!v.base) return <span className={cn("num", className)}>{own}</span>;
  const rateText = v.base.rateDate ? tr(v.base.stale ? "bookings.card.convertedAtCached" : "bookings.card.convertedAt", { date: fmtDate(new Date(v.base.rateDate), "dd MMM yyyy") }) : tr("bookings.card.convertedApprox");
  return (
    <Tooltip content={rateText}>
      <span tabIndex={0} className={cn("num", className)}>
        {own} <span className="text-muted">· ≈ {formatMoney(v.base.amount, v.base.currency, { decimals: 0 })}</span>
      </span>
    </Tooltip>
  );
}

function Footer({
  view: v,
  baseCurrency,
  refLabel,
  perforated,
  links,
  onAttachments,
}: {
  view: BookingView;
  baseCurrency: string;
  refLabel: string;
  perforated: boolean;
  links: ReturnType<typeof bookingLinks>;
} & CardActions) {
  const t = useTranslations();
  const b = v.booking;
  const n = v.attachments.length;
  const icon = "grid size-8 place-items-center rounded-lg text-muted hover:bg-ink/5 hover:text-ink [&_svg]:size-4";
  return (
    <div className={cn("relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm sm:px-5", perforated ? "border-t border-dashed border-border bg-surface-2/60" : "border-t border-border")}>
      {perforated ? (
        <>
          {/* Ticket notches where the stub tears off. */}
          <span aria-hidden className="absolute -left-2 -top-2 size-4 rounded-full border border-border bg-bg" />
          <span aria-hidden className="absolute -right-2 -top-2 size-4 rounded-full border border-border bg-bg" />
        </>
      ) : null}
      {b.confirmation_no ? (
        <button type="button" onClick={() => void copyText(b.confirmation_no!, tr("bookings.card.copied", { reference: b.confirmation_no! }))} className="group inline-flex items-center gap-1.5 rounded-md font-mono text-[13px] hover:text-accent" aria-label={t("bookings.card.copyReferenceNamed", { label: refLabel, reference: b.confirmation_no })}>
          <span className="text-muted">{refLabel}</span>
          <span className="font-semibold">{b.confirmation_no}</span>
          <Copy className="size-3.5 text-muted group-hover:text-accent" />
        </button>
      ) : null}
      <CostText view={v} baseCurrency={baseCurrency} className="text-muted" />
      <span className="ml-auto flex items-center">
        {links.checkIn ? (
          <Tooltip content={links.checkIn.known ? t("bookings.card.onlineCheckIn") : t("bookings.card.searchCheckInLong")}>
            <a href={links.checkIn.url} target="_blank" rel="noopener noreferrer" className={icon} aria-label={links.checkIn.known ? t("bookings.card.onlineCheckIn") : t("bookings.card.searchCheckInLong")}>
              <PlaneTakeoff />
            </a>
          </Tooltip>
        ) : null}
        {links.directions ? (
          <Tooltip content={t("bookings.card.directions")}>
            <a href={links.directions} target="_blank" rel="noopener noreferrer" className={icon} aria-label={t("bookings.card.directions")}>
              <Navigation />
            </a>
          </Tooltip>
        ) : null}
        {b.start_at || b.end_at ? (
          <Tooltip content={t("bookings.card.addToCalendar")}>
            <button type="button" onClick={() => downloadIcs(v)} className={icon} aria-label={t("bookings.card.addToCalendar")}>
              <CalendarPlus />
            </button>
          </Tooltip>
        ) : null}
        {n ? (
          <Tooltip content={n === 1 ? v.attachments[0]!.title : `${n} attachments`}>
            <button type="button" onClick={onAttachments} className={cn(icon, "w-auto gap-1 px-1.5 text-xs font-medium")} aria-label={n === 1 ? t("common.openNamed", { name: v.attachments[0]!.title }) : t("bookings.bookingCard.openAttachments2", { n })}>
              <Paperclip /> {n}
            </button>
          </Tooltip>
        ) : null}
      </span>
    </div>
  );
}
