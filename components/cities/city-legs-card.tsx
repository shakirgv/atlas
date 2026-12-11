"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ArrowRight, CircleCheck, CircleDashed, Pencil, Plus, Ticket, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveTransferNotes } from "@/actions/cities";
import type { CityLeg } from "@/lib/city-legs";
import type { TransferNote } from "@/lib/city-info";
import { fmtDate } from "@/lib/dates";
import { transportMeta } from "@/lib/transport";
import type { Booking } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SectionTitle } from "@/components/common/page-header";
import { BookingDialog } from "@/components/forms/booking-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function LegRow({ label, leg, booking, onCreate, onOpen, onEdit }: { label: string; leg: CityLeg | null; booking: Booking | null; onCreate: () => void; onOpen: () => void; onEdit?: () => void }) {
  const t = useTranslations();
  if (!leg) {
    return (
      <li className="flex items-center gap-3 rounded-xl border border-dashed border-border px-3 py-3 text-sm text-muted">
        <CircleDashed className="size-4 shrink-0" /> {t("cities.legs.nothingPlanned", { label })}
      </li>
    );
  }
  const meta = transportMeta(leg.mode);
  const when = [leg.date ? fmtDate(leg.date, "EEE d MMM") : null, leg.time ? (leg.arriveTime ? `${leg.time} → ${leg.arriveTime}` : leg.time) : null].filter(Boolean).join(", ");
  const code = [leg.carrier, leg.number].filter(Boolean).join(" ");
  const booked = leg.booking === "booked";
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border px-3 py-3" data-testid={`leg-${leg.direction}`}>
      <div className="flex items-start gap-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", booked ? "bg-visited-soft text-visited" : "bg-surface-2 text-muted")}>
          <meta.icon className="size-[18px]" aria-label={leg.mode ? meta.label : t("cities.legs.modeNotSet")} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 font-medium">
            <span className="truncate">{leg.from}</span> <ArrowRight className="size-3.5 shrink-0 text-muted" /> <span className="truncate">{leg.to}</span>
          </span>
          <span className="num text-sm text-muted">{[when, code].filter(Boolean).join(" · ") || t("cities.legs.noDetails")}</span>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", booked ? "bg-visited-soft" : leg.booking === "pending" ? "bg-planned-soft" : "bg-surface-2 text-muted")}>
          {booked ? <CircleCheck className="size-3 text-visited" /> : <CircleDashed className="size-3" />}
          {booked ? t("cities.legs.booked") : leg.booking === "pending" ? t("cities.stay.pending") : t("cities.legs.notBooked")}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 pl-12">
        {booking ? (
          <Button size="sm" variant="secondary" onClick={onOpen}>
            <Ticket /> {t("cities.legs.openBooking")}
          </Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={onCreate}>
            <Ticket /> {t("cities.legs.createBooking")}
          </Button>
        )}
        {onEdit && (
          <Button size="sm" variant="ghost" onClick={onEdit}>
            <Pencil /> {t("common.editDetails")}
          </Button>
        )}
      </div>
    </li>
  );
}

/** "Transfer to centre" notes, one per arrival point, saved on the city. */
function TransferNotes({ cityId, notes, suggestion }: { cityId: string; notes: TransferNote[]; suggestion: string | null }) {
  const t = useTranslations();
  const [rows, setRows] = useState<TransferNote[]>(notes);
  const [, start] = useTransition();
  const persist = (next: TransferNote[]) => {
    const before = rows;
    const clean = next.filter((r) => r.point.trim());
    setRows(next);
    start(async () => {
      const res = await saveTransferNotes(cityId, clean);
      if (!res.ok) {
        toast.error(res.error);
        setRows(before);
      }
    });
  };
  const edit = (i: number, patch: Partial<TransferNote>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const unused = suggestion && !rows.some((r) => r.point.toLowerCase() === suggestion.toLowerCase()) ? suggestion : null;
  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4" data-testid="transfer-notes">
      <h3 className="text-sm font-semibold">{t("cities.legs.transferTitle")}</h3>
      {rows.length === 0 && !unused && <p className="text-sm text-muted">{t("cities.legs.transferHint")}</p>}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1.5 sm:grid-cols-[9rem_minmax(0,1fr)_auto]">
          <Input aria-label={t("cities.legs.arrivalPoint")} placeholder={t("cities.legs.arrivalPoint")} value={r.point} maxLength={120} onChange={(e) => edit(i, { point: e.target.value })} onBlur={() => persist(rows)} className="col-span-2 sm:col-span-1" />
          <Input aria-label={t("cities.legs.transferTitle")} placeholder={t("cities.legs.transferPlaceholder")} value={r.note} maxLength={300} onChange={(e) => edit(i, { note: e.target.value })} onBlur={() => persist(rows)} />
          <Button variant="ghost" size="icon-sm" aria-label={t("cities.legs.removeNote", { name: r.point || t("cities.legs.thisNote") })} onClick={() => persist(rows.filter((_, j) => j !== i))}>
            <Trash2 />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {unused && (
          <Button size="sm" variant="secondary" onClick={() => setRows([...rows, { point: unused, note: "" }])}>
            <Plus /> {t("cities.cityLegsCard.addNote", { unused })}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setRows([...rows, { point: "", note: "" }])}>
          <Plus /> {t("cities.cityLegsCard.addArrivalPoint")}
        </Button>
      </div>
    </div>
  );
}

/** Two rows, the way in and the way out, each with its mode, route, time, carrier and whether it is booked. */
export function CityLegsCard({
  cityId,
  arrival,
  departure,
  bookings,
  transfers,
  onEditArrival,
}: {
  cityId: string;
  arrival: CityLeg | null;
  departure: CityLeg | null;
  bookings: Booking[];
  transfers: TransferNote[];
  onEditArrival: () => void;
}) {
  const tx = useTranslations();
  const [dialog, setDialog] = useState<{ booking: Booking | null; draft?: CityLeg["draft"] } | null>(null);
  const bookingOf = (leg: CityLeg | null) => (leg?.bookingId ? (bookings.find((b) => b.id === leg.bookingId) ?? null) : null);
  const row = (label: string, leg: CityLeg | null, edit?: () => void) => (
    <LegRow label={label} leg={leg} booking={bookingOf(leg)} onCreate={() => setDialog({ booking: null, draft: leg!.draft })} onOpen={() => setDialog({ booking: bookingOf(leg) })} onEdit={leg ? edit : undefined} />
  );
  return (
    <section className="card p-5" aria-labelledby="legs-title" data-testid="legs-card">
      <SectionTitle>
        <span id="legs-title">{tx("cities.legs.title")}</span>
      </SectionTitle>
      <ul className="flex flex-col gap-3">
        {row(tx("cities.legs.arrival"), arrival, onEditArrival)}
        {row(departure?.toHome ? tx("cities.legs.departureHome") : tx("cities.legs.departure"), departure)}
      </ul>
      <TransferNotes cityId={cityId} notes={transfers} suggestion={arrival?.to ?? null} key={transfers.map((t) => `${t.point}:${t.note}`).join("|")} />
      {dialog && <BookingDialog open onOpenChange={(o) => !o && setDialog(null)} booking={dialog.booking} draft={dialog.draft} />}
    </section>
  );
}
