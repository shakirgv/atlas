"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Paperclip } from "lucide-react";
import type { BookingType } from "@/lib/types";
import type { BookingView } from "@/lib/booking-view";
import { baseCost } from "@/lib/booking-view";
import { BOOKING_STATUS_META, extrasOf, PAYMENT_STATUS_META } from "@/lib/booking-model";
import { clock, startUtc, zoneLabel } from "@/lib/booking-time";
import { cancelState } from "@/lib/booking-actions";
import { fmtDate } from "@/lib/dates";
import { BOOKING_TYPE_META } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { CostText, copyText } from "./booking-card";

type Col = "type" | "title" | "when" | "where" | "pnr" | "status" | "payment" | "cancel" | "cost" | "files";
const COLS: { key: Col; label: string; sortable: boolean }[] = [
  { key: "type", get label() { return tr("common.type"); }, sortable: true },
  { key: "title", get label() { return tr("common.title"); }, sortable: true },
  { key: "when", get label() { return tr("bookings.table.dateTime"); }, sortable: true },
  { key: "where", get label() { return tr("bookings.table.route"); }, sortable: true },
  { key: "pnr", get label() { return tr("bookings.fields.reference"); }, sortable: true },
  { key: "status", get label() { return tr("bookings.table.booking"); }, sortable: true },
  { key: "payment", get label() { return tr("bookings.form.payment"); }, sortable: true },
  { key: "cancel", get label() { return tr("bookings.table.freeCancelUntil"); }, sortable: true },
  { key: "cost", get label() { return tr("bookings.form.cost"); }, sortable: true },
  { key: "files", get label() { return tr("bookings.table.files"); }, sortable: true },
];

const where = (v: BookingView) => (v.booking.from_label && v.booking.to_label ? `${v.booking.from_label} → ${v.booking.to_label}` : [v.place.flag, v.place.city ?? v.place.country ?? v.booking.to_label ?? v.booking.from_label].filter(Boolean).join(" "));

/** Every booking as a row; any column sorts. */
export function BookingsTable({ views, baseCurrency, onOpen, onAttachments }: { views: BookingView[]; baseCurrency: string; onOpen: (v: BookingView) => void; onAttachments: (v: BookingView) => void }) {
  const t = useTranslations();
  const [sort, setSort] = useState<{ col: Col; dir: 1 | -1 }>({ col: "when", dir: 1 });
  const rows = useMemo(() => {
    const key = (v: BookingView): string | number => {
      const b = v.booking;
      switch (sort.col) {
        case "type":
          return b.type;
        case "title":
          return b.title.toLowerCase();
        case "when":
          return startUtc(b, v.zones.start)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        case "where":
          return where(v).toLowerCase();
        case "pnr":
          return b.confirmation_no ?? "~";
        case "status":
          return b.status;
        case "payment":
          return extrasOf(b).paymentStatus;
        case "cancel":
          return extrasOf(b).freeCancelUntil ?? "9999";
        case "cost":
          return baseCost(v, baseCurrency) ?? -1;
        case "files":
          return v.attachments.length;
      }
    };
    return [...views].sort((a, b) => {
      const x = key(a);
      const y = key(b);
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * sort.dir;
    });
  }, [views, sort, baseCurrency]);

  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[980px] text-sm">
        <thead>
          <tr className="border-b border-border text-start text-xs text-muted">
            {COLS.map((c) => (
              <th key={c.key} scope="col" aria-sort={sort.col === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className="px-3 py-2.5 font-medium">
                <button type="button" onClick={() => setSort((s) => ({ col: c.key, dir: s.col === c.key ? (s.dir === 1 ? -1 : 1) : 1 }))} className="inline-flex items-center gap-1 hover:text-ink">
                  {c.label}
                  {sort.col === c.key ? sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => {
            const b = v.booking;
            const x = extrasOf(b);
            const meta = BOOKING_TYPE_META[b.type as BookingType] ?? BOOKING_TYPE_META.other;
            const cancel = cancelState(b, v.zones, new Date());
            const cancelled = b.status === "cancelled";
            return (
              <tr key={b.id} className={cn("border-b border-border/70 last:border-0 hover:bg-surface-2/60", cancelled && "text-muted line-through opacity-70")}>
                <td className="px-3 py-2">
                  <meta.icon className="size-4 text-accent" aria-label={meta.label} />
                </td>
                <td className="max-w-56 px-3 py-2">
                  <button type="button" onClick={() => onOpen(v)} className="truncate text-start font-medium hover:text-accent">
                    {b.title}
                  </button>
                </td>
                <td className="num whitespace-nowrap px-3 py-2">
                  {b.start_at ? (
                    <>
                      {fmtDate(b.start_at.slice(0, 10), "d MMM")} {clock(b.start_at) ?? ""}
                      {clock(b.start_at) && v.zones.start ? <span className="block text-[11px] text-muted">{zoneLabel(v.zones.start)}</span> : null}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="max-w-48 truncate px-3 py-2">{where(v) || "—"}</td>
                <td className="px-3 py-2">
                  {b.confirmation_no ? (
                    <button type="button" onClick={() => void copyText(b.confirmation_no!, tr("bookings.card.copied", { reference: b.confirmation_no! }))} className="inline-flex items-center gap-1 font-mono text-[13px] hover:text-accent" aria-label={t("documents.emergency.copy", { what: b.confirmation_no })}>
                      {b.confirmation_no} <Copy className="size-3 text-muted" />
                    </button>
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-3 py-2">{BOOKING_STATUS_META[b.status as keyof typeof BOOKING_STATUS_META]?.label ?? b.status}</td>
                <td className="whitespace-nowrap px-3 py-2">{cancelled ? "" : PAYMENT_STATUS_META[x.paymentStatus].label}</td>
                <td className={cn("whitespace-nowrap px-3 py-2", cancel?.tone === "soon" && "font-medium text-planned", cancel?.tone === "expired" && "text-muted")}>
                  {cancel ? (cancel.tone === "expired" ? t("bookings.card.nonRefundable") : fmtDate(cancel.until.slice(0, 10), "d MMM")) : ""}
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  <CostText view={v} baseCurrency={baseCurrency} />
                </td>
                <td className="px-3 py-2">
                  {v.attachments.length ? (
                    <button type="button" onClick={() => onAttachments(v)} className="inline-flex items-center gap-1 text-xs font-medium hover:text-accent" aria-label={t("bookings.bookingCard.openAttachments2", { n: v.attachments.length })}>
                      <Paperclip className="size-3.5" /> {v.attachments.length}
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
