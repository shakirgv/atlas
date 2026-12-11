"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, ClipboardPaste, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { saveBooking } from "@/actions/bookings";
import { attachDocumentFile, createDocument } from "@/actions/documents";
import { BOOKING_STATUSES, BOOKING_TYPES, type Booking, type BookingType, type DocumentType } from "@/lib/types";
import { BOOKING_TYPE_META } from "@/lib/icons";
import { nightsBetween } from "@/lib/booking-fields";
import { BOOKING_STATUS_META, bookingGroup, carrierTitle, extrasOf, PAYMENT_STATUS_META, PAYMENT_STATUSES, splitCarrier, type BookingDetails, type Endpoint, type PaymentStatus } from "@/lib/booking-model";
import { dayShift, fmtMinutes, spanMinutes, timeCheck, zoneLabel } from "@/lib/booking-time";
import { airportByCode, loadAirports } from "@/lib/airports";
import { isBookingType, MAX_PARSE_CHARS, regexParse, type ParsedBooking } from "@/lib/booking-parse";
import type { Zones } from "@/lib/booking-place";
import { pdfText } from "@/lib/pdf-text";
import { uploadDocumentFile } from "@/lib/upload";
import { cn } from "@/lib/utils";

import { CURRENCIES } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Tooltip } from "@/components/ui/tooltip";
import { useDefaultTripId, useWorkspace } from "@/components/shell/workspace";
import { DatePartsField } from "@/components/forms/date-parts-field";
import { DateRangePicker } from "@/components/forms/date-range-picker";
import { AddressField, AirportField, AttachmentsField, AutoMark, DateTimeField, MAX_ATTACHMENT_BYTES, StationField, type PendingFile } from "@/components/bookings/booking-form-fields";
import { ChoiceChips, MoreDetails, SubmitButton } from "./form-bits";
import { planningPrefs } from "@/lib/format";

/** Prefill for a new booking (an AI draft, a gap, a duplicate). Never saved until the form is submitted. */
export type BookingDraft = { [K in keyof Booking]?: Booking[K] | string | number | null };

type S = {
  type: BookingType;
  title: string;
  carrier: string;
  number: string;
  provider: string;
  car_class: string;
  fromLabel: string;
  from: Endpoint | null;
  toLabel: string;
  to: Endpoint | null;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  terminal_from: string;
  terminal_to: string;
  seat: string;
  baggage: string;
  baggage_kg: string;
  car_no: string;
  room_type: string;
  breakfast: "" | "yes" | "no";
  guests: string;
  phone: string;
  email: string;
  /** A stay's address in the local language and script, and its transliteration (SOS taxi card). */
  local_address: string;
  local_translit: string;
  confirmation_no: string;
  cost: string;
  currency: string;
  status: (typeof BOOKING_STATUSES)[number];
  payment_status: PaymentStatus;
  amount_paid: string;
  payment_due: string;
  cancelDate: string;
  cancelTime: string;
  notes: string;
  trip_id: string;
  trip_country_id: string;
  city_id: string;
  add_expense: boolean;
};

const str = (v: unknown) => (v == null ? "" : String(v));
const datePart = (v: unknown) => str(v).slice(0, 10);
const timePart = (v: unknown) => (str(v).length >= 16 ? str(v).slice(11, 16) : "");
const STATIONS: readonly string[] = ["train", "bus", "ferry", "car"];

/** The form state from a saved booking or a draft. Old bookings get their title split and zones carried in. */
function initial(src: BookingDraft | null, zones: Zones | null | undefined, fallback: { trip: string; currency: string }): S {
  const b = (src ?? {}) as Booking;
  const type = (isBookingType(str(b.type)) ? b.type : "flight") as BookingType;
  const x = extrasOf({ ...b, details: b.details ?? {} } as Booking);
  const d = x.details;
  const group = bookingGroup(type);
  const split = group === "transport" && type !== "car" && !d.carrier && !d.number ? splitCarrier(b.title) : { carrier: d.carrier ?? null, number: d.number ?? null };
  const withTz = (e: Endpoint | null | undefined, tz: string | null | undefined): Endpoint | null => (e || tz ? { ...(e ?? {}), tz: e?.tz ?? tz ?? null } : null);
  const stay = group === "stays";
  return {
    type,
    title: str(b.title),
    carrier: str(type === "car" ? (d.carrier ?? b.title?.split(" · ")[0]) : split.carrier),
    number: str(split.number),
    provider: str(d.provider),
    car_class: str(d.car_class),
    fromLabel: str(b.from_label),
    from: withTz(d.from, x.startTz ?? zones?.start),
    toLabel: str(b.to_label),
    to: withTz(d.to, x.endTz ?? zones?.end),
    startDate: datePart(b.start_at),
    startTime: timePart(b.start_at) || (stay && !src?.id && b.start_at ? planningPrefs().checkIn : ""),
    endDate: datePart(b.end_at),
    endTime: timePart(b.end_at) || (stay && !src?.id && b.end_at ? planningPrefs().checkOut : ""),
    terminal_from: str(d.terminal_from),
    terminal_to: str(d.terminal_to),
    seat: str(d.seat),
    baggage: str(d.baggage),
    baggage_kg: str(d.baggage_kg),
    car_no: str(d.car_no),
    room_type: str(d.room_type),
    breakfast: d.breakfast == null ? "" : d.breakfast ? "yes" : "no",
    guests: str(d.guests),
    phone: str(d.phone),
    email: str(d.email),
    local_address: str(d.local_address),
    local_translit: str(d.local_translit),
    confirmation_no: str(b.confirmation_no),
    cost: str(b.cost),
    currency: str(b.currency) || fallback.currency,
    status: (BOOKING_STATUSES as readonly string[]).includes(str(b.status)) ? (b.status as S["status"]) : "booked",
    payment_status: src?.payment_status || src?.id ? x.paymentStatus : "not_paid",
    amount_paid: str(x.amountPaid),
    payment_due: str(x.paymentDue),
    cancelDate: datePart(x.freeCancelUntil),
    cancelTime: timePart(x.freeCancelUntil),
    notes: str(x.notes),
    trip_id: str(b.trip_id) || fallback.trip,
    trip_country_id: str(b.trip_country_id),
    city_id: str(b.city_id),
    add_expense: false,
  };
}

const at = (date: string, time: string) => (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T${time || "00:00"}` : null);
const DOC_TYPE: Record<string, DocumentType> = { flight: "ticket", hotel: "accommodation", hostel: "accommodation", apartment: "accommodation", other: "other" };

/** Copy for each type: what the title, ends and times are called. */
function copyFor(type: BookingType) {
  switch (type) {
    case "flight":
      return { carrier: tr("bookings.fields.airline"), number: tr("bookings.fields.flightNumber"), from: tr("bookings.fields.fromAirport"), to: tr("bookings.fields.toAirport"), start: tr("bookings.fields.departs"), end: tr("bookings.fields.lands"), ref: tr("bookings.fields.pnr"), refPh: "QX4H8T" };
    case "train":
      return { carrier: tr("bookings.fields.operator"), number: tr("bookings.fields.trainNumber"), from: tr("bookings.fields.fromStation"), to: tr("bookings.fields.toStation"), start: tr("bookings.fields.departs"), end: tr("bookings.fields.arrives"), ref: tr("bookings.fields.pnrOrTicket"), refPh: "" };
    case "bus":
    case "ferry":
      return { carrier: tr("bookings.fields.operator"), number: "", from: type === "bus" ? tr("bookings.fields.fromStop") : tr("bookings.fields.fromPort"), to: type === "bus" ? tr("bookings.fields.toStop") : tr("bookings.fields.toPort"), start: tr("bookings.fields.departs"), end: tr("bookings.fields.arrives"), ref: tr("bookings.fields.ticketNumber"), refPh: "" };
    case "car":
      return { carrier: tr("bookings.fields.company"), number: "", from: tr("bookings.fields.pickUpLocation"), to: tr("bookings.fields.dropOffLocation"), start: tr("bookings.pickUp"), end: tr("bookings.dropOff"), ref: tr("bookings.fields.confirmationNumber"), refPh: "" };
    case "tour":
      return { carrier: "", number: "", from: tr("bookings.fields.meetingPoint"), to: "", start: tr("bookings.fields.starts"), end: tr("bookings.fields.ends"), ref: tr("bookings.fields.ticketNumber"), refPh: "" };
    case "other":
      return { carrier: "", number: "", from: tr("bookings.fields.location"), to: "", start: tr("bookings.fields.dateAndTime"), end: "", ref: tr("bookings.fields.reference"), refPh: "" };
    default:
      return { carrier: "", number: "", from: "", to: tr("bookings.fields.address"), start: tr("bookings.checkIn"), end: tr("bookings.checkOut"), ref: tr("bookings.fields.confirmationNumber"), refPh: "" };
  }
}

export function BookingDialog({
  open,
  onOpenChange,
  booking,
  documents = [],
  draft,
  attachmentIds,
  zones,
  stations = [],
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  booking?: Booking | null;
  draft?: BookingDraft;
  documents?: { id: string; title: string; type: string }[];
  /** The booking's attached documents (022); the old single link when not given. */
  attachmentIds?: string[];
  /** Zones shown on the card, carried into an old booking that has none saved. */
  zones?: Zones | null;
  /** Stations used in other bookings, suggested in the station fields. */
  stations?: { label: string; endpoint: Endpoint | null }[];
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const defaultTrip = useDefaultTripId();
  const [pending, start] = useTransition();
  const [s, setS] = useState<S>(() => initial(booking ?? draft ?? null, zones, { trip: defaultTrip ?? "", currency: ws.baseCurrency }));
  const [auto, setAuto] = useState<Set<keyof S>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [linked, setLinked] = useState<string[]>(() => attachmentIds ?? (booking?.document_id ? [booking.document_id] : []));
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [paste, setPaste] = useState<{ open: boolean; text: string; busy: boolean; message: string | null }>({ open: false, text: "", busy: false, message: null });

  const set = <K extends keyof S>(k: K, v: S[K]) => {
    setS((p) => ({ ...p, [k]: v }));
    setAuto((a) => (a.has(k) ? new Set([...a].filter((x) => x !== k)) : a));
  };
  const c = copyFor(s.type);
  const group = bookingGroup(s.type);
  const stay = group === "stays";
  const startTz = stay ? (s.to?.tz ?? null) : (s.from?.tz ?? s.to?.tz ?? null);
  const endTz = stay ? (s.to?.tz ?? null) : group === "transport" ? (s.to?.tz ?? s.from?.tz ?? null) : startTz;
  const startAt = at(s.startDate, s.startTime);
  const endAt = at(s.endDate, s.endTime);
  const minutes = group === "transport" && s.startTime && s.endTime ? spanMinutes(startAt, startTz, endAt, endTz) : null;
  const shift = dayShift(startAt, endAt);
  const check = group === "transport" ? timeCheck({ type: s.type, minutes }) : null;
  const nights = stay ? nightsBetween(startAt, endAt) : null;
  const cancelTz = stay ? endTz : startTz;

  const docOptions = useMemo(() => documents.map((d) => ({ id: d.id, title: d.title, type: d.type })), [documents]);
  const linkedDocs = linked.flatMap((id) => docOptions.filter((d) => d.id === id));

  const title = (() => {
    if (group === "transport" && s.type !== "car") {
      const code = carrierTitle({ carrier: s.carrier.trim(), number: s.number.trim() });
      return code || [s.fromLabel, s.toLabel].filter(Boolean).join(" → ") || BOOKING_TYPE_META[s.type].label;
    }
    if (s.type === "car") return [s.carrier.trim(), s.car_class.trim()].filter(Boolean).join(" · ");
    return s.title.trim();
  })();

  /** Fill the form from what was read; nothing is saved. */
  const apply = async (p: Partial<ParsedBooking>) => {
    const keys = new Set<keyof S>();
    const patch: Partial<S> = {};
    const put = <K extends keyof S>(k: K, v: S[K] | null | undefined) => {
      if (v == null || v === "") return;
      patch[k] = v as S[K];
      keys.add(k);
    };
    const type = isBookingType(p.type) ? p.type : p.property_name ? "hotel" : null;
    if (type) put("type", type);
    const isStayType = bookingGroup(type ?? s.type) === "stays";
    put("carrier", p.carrier);
    put("number", p.number);
    if (isStayType) {
      put("title", p.property_name);
      put("toLabel", p.address);
      const inAt = p.check_in ?? p.depart;
      const outAt = p.check_out ?? p.arrive;
      put("startDate", inAt?.slice(0, 10));
      put("startTime", inAt && inAt.length >= 16 ? inAt.slice(11, 16) : inAt ? planningPrefs().checkIn : null);
      put("endDate", outAt?.slice(0, 10));
      put("endTime", outAt && outAt.length >= 16 ? outAt.slice(11, 16) : outAt ? planningPrefs().checkOut : null);
      put("room_type", p.room_type);
      if (p.guests != null) put("guests", String(p.guests));
    } else {
      put("startDate", p.depart?.slice(0, 10));
      put("startTime", p.depart && p.depart.length >= 16 ? p.depart.slice(11, 16) : null);
      put("endDate", p.arrive?.slice(0, 10));
      put("endTime", p.arrive && p.arrive.length >= 16 ? p.arrive.slice(11, 16) : null);
      if ((type ?? s.type) === "tour" || (type ?? s.type) === "other") put("title", p.carrier && p.number ? `${p.carrier} ${p.number}` : (p.property_name ?? p.carrier));
      const rows = (type ?? s.type) === "flight" ? await loadAirports() : null;
      for (const [side, value] of [
        ["from", p.from],
        ["to", p.to],
      ] as const) {
        if (!value) continue;
        const a = rows ? airportByCode(rows, value) : null;
        put(side === "from" ? "fromLabel" : "toLabel", a ? a.code : value);
        if (a) put(side, { code: a.code, name: a.name, city: a.city, country: a.country, lat: a.lat, lng: a.lng, tz: a.tz });
      }
    }
    put("confirmation_no", p.pnr);
    if (p.cost != null) put("cost", String(p.cost));
    if (p.currency && CURRENCIES.includes(p.currency as (typeof CURRENCIES)[number])) put("currency", p.currency);
    put("seat", p.seat);
    put("terminal_from", p.terminal_from);
    put("terminal_to", p.terminal_to);
    put("baggage", p.baggage);
    setS((prev) => ({ ...prev, ...patch }));
    setAuto(keys);
    return keys.size;
  };

  const readConfirmation = async () => {
    const text = paste.text.trim();
    if (text.length < 10) return setPaste((p) => ({ ...p, message: tx("bookings.form.pasteFirst") }));
    setPaste((p) => ({ ...p, busy: true, message: null }));
    let message: string;
    try {
      const res = await fetch("/api/bookings/parse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: text.slice(0, MAX_PARSE_CHARS) }) });
      const json = (await res.json()) as { booking?: ParsedBooking; error?: string };
      if (json.booking) {
        const n = await apply(json.booking);
        message = n ? tx("bookings.form.filledCheck", { fields: tr("units.fields", { count: n }) }) : tx("bookings.form.nothingRead");
        if (n) setPaste((p) => ({ ...p, open: false }));
      } else {
        const n = await apply(regexParse(text));
        message = `${json.error ?? tx("bookings.form.aiCouldntRead")} ${n ? tx("bookings.form.filledWithoutAiCodes", { fields: tr("units.fields", { count: n }) }) : tx("bookings.form.fillByHand")}`;
      }
    } catch {
      const n = await apply(regexParse(text));
      message = `${tx("bookings.form.couldntReachAi")} ${n ? tx("bookings.form.filledWithoutAi", { fields: tr("units.fields", { count: n }) }) : tx("bookings.form.fillByHand")}`;
    }
    setPaste((p) => ({ ...p, busy: false, message }));
  };

  const readPdf = async (file: File) => {
    setPaste((p) => ({ ...p, open: true, busy: true, message: null }));
    try {
      const text = await pdfText(file);
      setPaste((p) => ({ ...p, busy: false, text: text.slice(0, MAX_PARSE_CHARS), message: text ? tx("bookings.form.pdfTextRead") : tx("bookings.form.pdfNoText") }));
    } catch {
      setPaste((p) => ({ ...p, busy: false, message: tx("bookings.form.pdfFailed") }));
    }
  };

  const addFiles = (list: File[]) => {
    const ok = list.filter((f) => /^(application\/pdf|image\/)/.test(f.type) || /\.(pdf|jpe?g|png|webp|heic)$/i.test(f.name));
    const big = ok.filter((f) => f.size > MAX_ATTACHMENT_BYTES);
    setFileError(big.length ? tx("bookings.form.filesTooBig", { files: big.map((f) => f.name).join(", ") }) : ok.length < list.length ? tx("bookings.form.onlyPdfImages") : null);
    setFiles((p) => [...p, ...ok.filter((f) => f.size <= MAX_ATTACHMENT_BYTES).map((file) => ({ key: crypto.randomUUID(), file }))]);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) return setError(group === "stays" ? tx("bookings.form.enterPropertyName") : s.type === "car" ? tx("bookings.form.enterCompany") : tx("bookings.form.enterTitle"));
    if (!s.trip_id) return setError(tx("common.pickTrip"));
    if (s.startDate === "incomplete" || s.endDate === "incomplete" || s.payment_due === "incomplete" || s.cancelDate === "incomplete") return setError(tx("bookings.form.finishDate"));
    setError(null);
    start(async () => {
      // Upload new files first: each becomes a document of this trip, then an attachment.
      const ids = [...linked];
      for (const f of files) {
        const created = await createDocument({ title: f.file.name.replace(/\.[^.]+$/, "") || title, type: DOC_TYPE[s.type] ?? "ticket", trip_id: s.trip_id, trip_country_id: s.trip_country_id || null, reference_no: s.confirmation_no || null, notes: tx("bookings.form.attachedNote", { title }) });
        if (!created.ok) return void toast.error(created.error);
        try {
          const uploaded = await uploadDocumentFile(ws.userId, created.data.id, f.file);
          const attached = await attachDocumentFile(created.data.id, uploaded);
          if (!attached.ok) return void toast.error(attached.error);
        } catch (err) {
          return void toast.error(err instanceof Error ? err.message : tx("common.uploadFailed"));
        }
        ids.push(created.data.id);
      }
      setFiles([]);
      setLinked(ids);
      const details: BookingDetails = {
        carrier: s.type === "car" || group === "transport" ? s.carrier.trim() || null : null,
        number: s.number.trim() || null,
        provider: s.provider.trim() || null,
        car_class: s.car_class.trim() || null,
        from: s.from,
        to: s.to,
        terminal_from: s.terminal_from.trim() || null,
        terminal_to: s.terminal_to.trim() || null,
        seat: s.seat.trim() || null,
        baggage: s.baggage.trim() || null,
        baggage_kg: s.type === "flight" && Number(s.baggage_kg) > 0 ? Math.min(200, Number(s.baggage_kg)) : null,
        car_no: s.car_no.trim() || null,
        room_type: s.room_type.trim() || null,
        breakfast: s.breakfast ? s.breakfast === "yes" : null,
        guests: s.guests ? Number(s.guests) : null,
        phone: s.phone.trim() || null,
        email: s.email.trim() || null,
        local_address: stay ? s.local_address.trim() || null : null,
        local_translit: stay ? s.local_translit.trim() || null : null,
      };
      const twoEnds = group === "transport";
      const res = await saveBooking(booking?.id ?? null, {
        trip_id: s.trip_id,
        trip_country_id: s.trip_country_id || null,
        city_id: s.city_id || null,
        document_id: ids[0] ?? null,
        type: s.type,
        title,
        from_label: stay ? null : s.fromLabel.trim() || null,
        to_label: stay || twoEnds ? s.toLabel.trim() || null : null,
        start_at: startAt,
        end_at: s.type === "other" ? null : endAt,
        confirmation_no: s.confirmation_no.trim() || null,
        cost: s.cost,
        currency: s.cost ? s.currency : null,
        status: s.status,
        add_expense: s.add_expense,
        start_tz: startTz,
        end_tz: endTz,
        payment_status: s.payment_status,
        amount_paid: s.payment_status === "deposit" || s.payment_status === "pay_at_property" ? s.amount_paid : null,
        payment_due: s.payment_status === "deposit" || s.payment_status === "pay_at_property" ? s.payment_due || null : null,
        free_cancel_until: at(s.cancelDate, s.cancelTime || "23:59"),
        notes: s.notes,
        details,
        attachment_ids: ids,
      });
      if (!res.ok) return void toast.error(res.error);
      if (res.data.needsMigration) toast.warning(res.data.needsMigration, { duration: 12000 });
      else toast.success(booking ? tx("bookings.form.updated") : s.add_expense ? tx("bookings.form.savedWithExpense") : tx("bookings.form.saved"));
      onOpenChange(false);
    });
  };

  const label = (text: string, key?: keyof S | (keyof S)[]) => (
    <>
      {text}
      <AutoMark on={Array.isArray(key) ? key.some((k) => auto.has(k)) : key ? auto.has(key) : false} />
    </>
  );
  const halfOnWide = "grid gap-3 sm:grid-cols-2";

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={booking ? tx("bookings.form.editTitle") : tx("common.addBooking")}
      description={booking ? undefined : tx("bookings.form.description")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {tx("common.cancel")}
          </Button>
          <SubmitButton form="booking-form" pending={pending} disabled={!ws.trips.length}>
            {booking ? tx("common.saveChanges") : tx("bookings.form.save")}
          </SubmitButton>
        </>
      }
    >
      {!ws.trips.length ? (
        <p className="rounded-xl bg-surface-2 p-4 text-sm text-muted">{tx("bookings.form.createTripFirst")}</p>
      ) : (
        <form id="booking-form" onSubmit={submit} className="flex flex-col gap-4 pb-2" noValidate>
          <div className="flex flex-col gap-2">
            <Button type="button" variant="secondary" className="self-start" onClick={() => setPaste((p) => ({ ...p, open: !p.open }))} aria-expanded={paste.open}>
              <ClipboardPaste /> {tx("bookings.form.pasteConfirmation")}
            </Button>
            {paste.open ? (
              <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2/60 p-3">
                <Textarea
                  aria-label={tx("bookings.form.confirmationText")}
                  rows={5}
                  value={paste.text}
                  onChange={(e) => setPaste((p) => ({ ...p, text: e.target.value }))}
                  placeholder={tx("bookings.form.pastePlaceholder")}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" onClick={() => void readConfirmation()} disabled={paste.busy}>
                    {paste.busy ? <Loader2 className="animate-spin" /> : <Sparkles />} {tx("bookings.form.fillForm")}
                  </Button>
                  <span className="text-xs text-muted">{tx("bookings.form.pastePdfHint")}</span>
                </div>
              </div>
            ) : null}
            {paste.message ? (
              <p role="status" className="rounded-lg bg-wishlist-soft px-3 py-2 text-xs">
                {paste.message}
              </p>
            ) : null}
          </div>

          <ChoiceChips name="Booking type" value={s.type} onChange={(v) => set("type", v)} options={BOOKING_TYPES.map((t) => ({ value: t, label: BOOKING_TYPE_META[t].label, icon: BOOKING_TYPE_META[t].icon }))} />

          {/* What it is */}
          {group === "transport" ? (
            <div className={cn("grid gap-3", c.number ? "grid-cols-2" : "")}>
              <Field label={label(c.carrier, "carrier")} htmlFor="bk-carrier">
                <Input id="bk-carrier" value={s.carrier} onChange={(e) => set("carrier", e.target.value)} placeholder={s.type === "flight" ? "AZAL" : s.type === "train" ? "Russian Railways" : s.type === "car" ? "Sixt" : "FlixBus"} />
              </Field>
              {c.number ? (
                <Field label={label(c.number, "number")} htmlFor="bk-number">
                  <Input id="bk-number" value={s.number} onChange={(e) => set("number", e.target.value.toUpperCase())} placeholder={s.type === "flight" ? "J2 8015" : "752A"} className="font-mono" />
                </Field>
              ) : null}
            </div>
          ) : (
            <Field label={label(stay ? tx("bookings.formLabels.typeName", { type: BOOKING_TYPE_META[s.type].label }) : s.type === "tour" ? tx("common.name") : tx("common.title"), "title")} htmlFor="bk-title">
              <Input id="bk-title" value={s.title} onChange={(e) => set("title", e.target.value)} placeholder={stay ? "Hotel Metropol" : s.type === "tour" ? "Kremlin guided tour" : "Bolshoi Theatre tickets"} />
            </Field>
          )}

          {/* Where */}
          {s.type === "flight" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label={label(c.from, ["fromLabel", "from"])} htmlFor="bk-from">
                <AirportField id="bk-from" label={c.from} value={s.fromLabel} endpoint={s.from} onChange={(l, e) => (set("fromLabel", l), set("from", e))} />
              </Field>
              <Field label={label(c.to, ["toLabel", "to"])} htmlFor="bk-to">
                <AirportField id="bk-to" label={c.to} value={s.toLabel} endpoint={s.to} onChange={(l, e) => (set("toLabel", l), set("to", e))} />
              </Field>
            </div>
          ) : STATIONS.includes(s.type) ? (
            <div className={halfOnWide}>
              <Field label={label(c.from, "fromLabel")} htmlFor="bk-from">
                <StationField id="bk-from" label={c.from} value={s.fromLabel} endpoint={s.from} suggestions={stations} onChange={(l, e) => (set("fromLabel", l), set("from", e))} />
              </Field>
              <Field label={label(c.to, "toLabel")} htmlFor="bk-to">
                <StationField id="bk-to" label={c.to} value={s.toLabel} endpoint={s.to} suggestions={stations} onChange={(l, e) => (set("toLabel", l), set("to", e))} />
              </Field>
            </div>
          ) : stay ? (
            <Field label={label(tx("bookings.fields.address"), "toLabel")} htmlFor="bk-address">
              <AddressField id="bk-address" label={tx("common.address")} value={s.toLabel} endpoint={s.to} onChange={(l, e) => (set("toLabel", l), set("to", e))} placeholder="Tverskaya 3, Moscow" />
            </Field>
          ) : (
            <Field label={label(c.from, "fromLabel")} htmlFor="bk-from">
              <AddressField id="bk-from" label={c.from} value={s.fromLabel} endpoint={s.from} onChange={(l, e) => (set("fromLabel", l), set("from", e))} placeholder={s.type === "tour" ? "Red Square, by the GUM entrance" : tx("bookings.fields.addressOrPlace")} />
            </Field>
          )}
          {stay && (
            <div className={halfOnWide}>
              <Field label={tx("places.dialog.localAddress")} htmlFor="bk-local-address" hint={tx("places.dialog.localAddressHint")}>
                <Input id="bk-local-address" value={s.local_address} onChange={(e) => set("local_address", e.target.value)} placeholder="Тверская ул., 3, Москва" />
              </Field>
              <Field label={tx("places.dialog.transliteration")} htmlFor="bk-local-translit">
                <Input id="bk-local-translit" value={s.local_translit} onChange={(e) => set("local_translit", e.target.value)} placeholder="Tverskaya ul., 3, Moskva" />
              </Field>
            </div>
          )}

          {/* When */}
          {stay ? (
            <div className="flex flex-col gap-2">
              <Field label={label(tx("bookings.form.checkInOut"), ["startDate", "endDate"])} htmlFor="bk-range">
                <DateRangePicker
                  id="bk-range"
                  value={{ start: s.startDate, end: s.endDate }}
                  onChange={(r) => {
                    set("startDate", r.start);
                    set("endDate", r.end);
                    if (r.start && !s.startTime) set("startTime", planningPrefs().checkIn);
                    if (r.end && !s.endTime) set("endTime", planningPrefs().checkOut);
                  }}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={label(tx("bookings.form.checkInFrom"), "startTime")} htmlFor="bk-in-time">
                  <Input id="bk-in-time" type="time" value={s.startTime} onChange={(e) => set("startTime", e.target.value)} />
                </Field>
                <Field label={label(tx("bookings.form.checkOutBy"), "endTime")} htmlFor="bk-out-time">
                  <Input id="bk-out-time" type="time" value={s.endTime} onChange={(e) => set("endTime", e.target.value)} />
                </Field>
              </div>
              <p className="num text-xs text-muted" aria-live="polite">
                {[nights ? tr("units.nights", { count: nights }) : null, endTz ? zoneLabel(endTz) : null].filter(Boolean).join(" · ")}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <Field label={label(c.start, ["startDate", "startTime"])} htmlFor="bk-start">
                <DateTimeField id="bk-start" label={c.start} date={s.startDate} time={s.startTime} onDate={(v) => set("startDate", v)} onTime={(v) => set("startTime", v)} tz={startTz} />
              </Field>
              {c.end ? (
                <Field label={label(c.end, ["endDate", "endTime"])} htmlFor="bk-end">
                  <DateTimeField
                    id="bk-end"
                    label={c.end}
                    date={s.endDate}
                    time={s.endTime}
                    onDate={(v) => set("endDate", v)}
                    onTime={(v) => {
                      set("endTime", v);
                      // An arrival time before the departure on the same day is the next day.
                      if (group === "transport" && !s.endDate && s.startDate && v && s.startTime && v < s.startTime) set("endDate", new Date(Date.parse(`${s.startDate}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10));
                      else if (!s.endDate && s.startDate && v) set("endDate", s.startDate);
                    }}
                    tz={endTz}
                    note={shift > 0 ? `+${tr("units.days", { count: shift })}` : null}
                  />
                </Field>
              ) : null}
              {minutes != null ? (
                <p className={cn("num flex items-center gap-1.5 text-xs", check ? "font-medium" : "text-muted")} aria-live="polite">
                  {check ? <AlertTriangle className="size-3.5 text-planned" /> : null}
                  {check ? check.text : tx("bookings.form.duration", { duration: fmtMinutes(minutes) })}
                </p>
              ) : null}
            </div>
          )}

          {/* Type details */}
          {s.type === "flight" ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label={label(tx("bookings.fields.terminalFrom"), "terminal_from")} htmlFor="bk-tf">
                <Input id="bk-tf" value={s.terminal_from} onChange={(e) => set("terminal_from", e.target.value)} />
              </Field>
              <Field label={label(tx("bookings.fields.terminalTo"), "terminal_to")} htmlFor="bk-tt">
                <Input id="bk-tt" value={s.terminal_to} onChange={(e) => set("terminal_to", e.target.value)} />
              </Field>
              <Field label={label(tx("bookings.fields.seat"), "seat")} htmlFor="bk-seat">
                <Input id="bk-seat" value={s.seat} onChange={(e) => set("seat", e.target.value.toUpperCase())} placeholder="14C" />
              </Field>
              <Field label={label(tx("bookings.fields.baggage"), "baggage")} htmlFor="bk-bag">
                <Input id="bk-bag" value={s.baggage} onChange={(e) => set("baggage", e.target.value)} placeholder={tx("bookings.form.baggagePlaceholder")} />
              </Field>
              <Field label={tx("bookings.form.checkedBaggageKg")} htmlFor="bk-bag-kg" hint={tx("bookings.form.checkedBaggageHint")}>
                <Input
                  id="bk-bag-kg"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={200}
                  step={0.5}
                  value={s.baggage_kg}
                  onChange={(e) => set("baggage_kg", e.target.value)}
                  placeholder="23"
                />
              </Field>
            </div>
          ) : s.type === "train" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label={label(tx("bookings.fields.carWagon"), "car_no")} htmlFor="bk-car">
                <Input id="bk-car" value={s.car_no} onChange={(e) => set("car_no", e.target.value)} placeholder="07" />
              </Field>
              <Field label={label(tx("bookings.fields.seat"), "seat")} htmlFor="bk-seat">
                <Input id="bk-seat" value={s.seat} onChange={(e) => set("seat", e.target.value)} placeholder="23" />
              </Field>
            </div>
          ) : s.type === "bus" || s.type === "ferry" ? (
            <Field label={label(tx("bookings.fields.seat"), "seat")} htmlFor="bk-seat">
              <Input id="bk-seat" value={s.seat} onChange={(e) => set("seat", e.target.value)} />
            </Field>
          ) : s.type === "car" ? (
            <Field label={label(tx("bookings.fields.carClass"), "car_class")} htmlFor="bk-class">
              <Input id="bk-class" value={s.car_class} onChange={(e) => set("car_class", e.target.value)} placeholder="Compact · VW Golf" />
            </Field>
          ) : s.type === "tour" ? (
            <Field label={label(tx("bookings.fields.provider"), "provider")} htmlFor="bk-provider">
              <Input id="bk-provider" value={s.provider} onChange={(e) => set("provider", e.target.value)} placeholder="GetYourGuide" />
            </Field>
          ) : stay ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label={label(tx("bookings.fields.roomType"), "room_type")} htmlFor="bk-room" className="col-span-2">
                <Input id="bk-room" value={s.room_type} onChange={(e) => set("room_type", e.target.value)} placeholder={tx("bookings.form.roomPlaceholder")} />
              </Field>
              <Field label={tx("bookings.fields.breakfastIncluded")} htmlFor="bk-breakfast">
                <NativeSelect id="bk-breakfast" value={s.breakfast} onChange={(e) => set("breakfast", e.target.value as S["breakfast"])}>
                  <option value="">—</option>
                  <option value="yes">{tx("common.yes")}</option>
                  <option value="no">{tx("common.no")}</option>
                </NativeSelect>
              </Field>
              <Field label={label(tx("bookings.fields.guests"), "guests")} htmlFor="bk-guests">
                <Input id="bk-guests" inputMode="numeric" value={s.guests} onChange={(e) => set("guests", e.target.value.replace(/\D/g, "").slice(0, 2))} />
              </Field>
              <Field label={tx("bookings.fields.propertyPhone")} htmlFor="bk-phone">
                <Input id="bk-phone" type="tel" value={s.phone} onChange={(e) => set("phone", e.target.value)} />
              </Field>
              <Field label={tx("bookings.fields.propertyEmail")} htmlFor="bk-email">
                <Input id="bk-email" type="email" value={s.email} onChange={(e) => set("email", e.target.value)} />
              </Field>
            </div>
          ) : null}

          <Field label={label(c.ref, "confirmation_no")} htmlFor="bk-conf">
            <Input id="bk-conf" className="font-mono" placeholder={c.refPh} value={s.confirmation_no} onChange={(e) => set("confirmation_no", e.target.value)} />
          </Field>

          {/* Money and status */}
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <Field label={label(tx("bookings.form.cost"), "cost")} htmlFor="bk-cost">
              <Input id="bk-cost" inputMode="decimal" value={s.cost} onChange={(e) => set("cost", e.target.value)} />
            </Field>
            <Field label={label(tx("common.currency"), "currency")} htmlFor="bk-cur">
              <NativeSelect id="bk-cur" value={s.currency} onChange={(e) => set("currency", e.target.value)}>
                {CURRENCIES.map((cur) => (
                  <option key={cur}>{cur}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field label={tx("countries.editDialog.bookingStatus")}>
            <ChoiceChips name="Booking status" value={s.status} onChange={(v) => set("status", v)} options={(["pending", "booked", "cancelled"] as const).map((v) => ({ value: v, label: BOOKING_STATUS_META[v].label }))} />
            <p className="mt-1 text-xs text-muted">{BOOKING_STATUS_META[s.status].tip}</p>
          </Field>
          <Field label={tx("bookings.form.payment")}>
            <ChoiceChips name="Payment status" value={s.payment_status} onChange={(v) => set("payment_status", v)} options={PAYMENT_STATUSES.map((v) => ({ value: v, label: PAYMENT_STATUS_META[v].label }))} />
            <p className="mt-1 text-xs text-muted">{PAYMENT_STATUS_META[s.payment_status].tip}</p>
          </Field>
          {s.payment_status === "deposit" || s.payment_status === "pay_at_property" ? (
            <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
              <Field label={tx("bookings.form.amountPaid", { currency: s.currency })} htmlFor="bk-paid">
                <Input id="bk-paid" inputMode="decimal" value={s.amount_paid} onChange={(e) => set("amount_paid", e.target.value)} placeholder="0" />
              </Field>
              <Field label={s.payment_status === "pay_at_property" ? tx("bookings.form.dueOnOrCheckIn") : tx("bookings.form.restDueOn")} htmlFor="bk-due">
                <DatePartsField id="bk-due" label={tx("bookings.form.dueDate")} value={s.payment_due} onChange={(v) => set("payment_due", v)} shortMonths />
              </Field>
            </div>
          ) : null}
          <Field label={tx("bookings.form.freeCancelUntil")} htmlFor="bk-cancel">
            <DateTimeField id="bk-cancel" label={tx("bookings.form.freeCancelUntil")} date={s.cancelDate} time={s.cancelTime} onDate={(v) => set("cancelDate", v)} onTime={(v) => set("cancelTime", v)} tz={cancelTz} />
          </Field>

          <Field label={tx("bookings.form.attachments")}>
            <AttachmentsField
              linked={linkedDocs}
              documents={docOptions}
              files={files}
              onLink={(id) => setLinked((l) => [...l, id])}
              onUnlink={(id) => setLinked((l) => l.filter((x) => x !== id))}
              onFiles={addFiles}
              onRemoveFile={(key) => setFiles((f) => f.filter((x) => x.key !== key))}
              onReadPdf={(f) => void readPdf(f)}
              error={fileError}
            />
          </Field>

          <Field label={tx("common.notes")} htmlFor="bk-notes">
            <Textarea id="bk-notes" rows={3} value={s.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>

          <MoreDetails defaultOpen={Boolean(booking)} label={tx("bookings.form.placeSection")}>
            <div className="grid grid-cols-2 gap-3">
              {ws.trips.length > 1 && (
                <Field label={tx("common.trip")} htmlFor="bk-trip" className="col-span-2">
                  <NativeSelect id="bk-trip" value={s.trip_id} onChange={(e) => setS((p) => ({ ...p, trip_id: e.target.value, trip_country_id: "", city_id: "" }))}>
                    {ws.trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              )}
              <Field label={tx("common.country")} htmlFor="bk-country">
                <NativeSelect id="bk-country" value={s.trip_country_id} onChange={(e) => setS((p) => ({ ...p, trip_country_id: e.target.value, city_id: "" }))}>
                  <option value="">{tx("bookings.form.automatic")}</option>
                  {ws.countries
                    .filter((x) => x.trip_id === s.trip_id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.flag} {x.name}
                      </option>
                    ))}
                </NativeSelect>
              </Field>
              <Field label={tx("common.city")} htmlFor="bk-city">
                <NativeSelect id="bk-city" value={s.city_id} onChange={(e) => set("city_id", e.target.value)}>
                  <option value="">{tx("bookings.form.automatic")}</option>
                  {ws.cities
                    .filter((x) => (s.trip_country_id ? x.trip_country_id === s.trip_country_id : ws.countries.some((k) => k.id === x.trip_country_id && k.trip_id === s.trip_id)))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </NativeSelect>
              </Field>
              <p className="col-span-2 -mt-1 text-xs text-muted">{tx("bookings.form.automaticHint")}</p>
            </div>
            {!booking && (
              <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
                <span>
                  {tx.rich("bookings.form.alsoExpense", { currency: ws.baseCurrency, hint: (c) => <span className="block text-xs text-muted">{c}</span> })}
                </span>
                <Switch checked={s.add_expense} onCheckedChange={(v) => set("add_expense", v)} />
              </label>
            )}
          </MoreDetails>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          {auto.size ? (
            <Tooltip content={tx("bookings.form.autoFilledNote")}>
              <p tabIndex={0} className="flex items-center gap-1.5 text-xs text-muted">
                <Sparkles className="size-3.5 text-wishlist" /> {tx("bookings.form.fieldsAutoFilled", { count: auto.size })}
              </p>
            </Tooltip>
          ) : null}
        </form>
      )}
    </ResponsiveDialog>
  );
}
