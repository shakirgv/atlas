import { tr } from "@/lib/i18n";
/**
 * Heads-up items from bookings: money still to pay within 7 days, free cancellation ending within 3 days,
 * and online check-in that is open now. Pure: server, browser and tests.
 */
import type { Alert } from "@/lib/alerts";
import { checkInLink } from "@/lib/airlines";
import { cancelState, paymentDue } from "@/lib/booking-actions";
import { bookingGroup, extrasOf } from "@/lib/booking-model";
import type { Zones } from "@/lib/booking-place";
import { clock, utcOf, zoneLabel } from "@/lib/booking-time";
import { fmtDate } from "@/lib/dates";
import { BOOKING_TYPE_META } from "@/lib/icons";
import { formatMoney } from "@/lib/money";

import type { Booking, BookingType } from "@/lib/types";

export const PAYMENT_DUE_DAYS = 7;
const DAY = 86_400_000;

export type AlertBooking = { booking: Booking; zones: Zones; city: string | null };

/** "Moscow hotel", else the booking's title. */
const named = ({ booking: b, city }: AlertBooking) => (city && bookingGroup(b.type) === "stays" ? `${city} ${(BOOKING_TYPE_META[b.type as BookingType] ?? BOOKING_TYPE_META.other).label.toLowerCase()}` : b.title);

const daysTo = (date: string, today: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : tr("places.duplicates.inCity", { city: tr("units.days", { count: n }) }));

/** When online check-in opens and the flight leaves, as UTC moments. */
export function checkInWindow(b: Booking, zones: Zones): { opens: Date; departs: Date; url: string; known: boolean } | null {
  if (b.type !== "flight" || b.status === "cancelled" || !b.start_at || b.start_at.length < 16) return null;
  const departs = utcOf(b.start_at, zones.start);
  if (!departs) return null;
  const d = extrasOf(b).details;
  const link = checkInLink(d.carrier ?? b.title, d.number);
  return { opens: new Date(departs.getTime() - link.hours * 3_600_000), departs, url: link.url, known: link.known };
}

/** Leads in days: how early a payment due date and the end of free cancellation show up. */
export function bookingAlerts(list: AlertBooking[], now: Date, today: string, leads: { payment?: number; cancel?: number } = {}): Alert[] {
  const payLead = leads.payment ?? PAYMENT_DUE_DAYS;
  const cancelLead = leads.cancel ?? 3;
  const out: Alert[] = [];
  for (const item of list) {
    const b = item.booking;
    if (b.status === "cancelled") continue;
    const name = named(item);

    const due = paymentDue(b);
    if (due?.due) {
      const n = daysTo(due.due, today);
      if (n <= payLead && n >= -1) {
        const amount = due.amount != null && due.amount > 0 ? formatMoney(due.amount, due.currency ?? "USD") : null;
        out.push({
          id: `pay-${b.id}`,
          level: n <= 2 ? "warning" : "info",
          kind: "booking",
          title: n < 0 ? tr("bookings.alerts.paymentOverdue", { name, date: fmtDate(due.due, "d MMM") }) : `Pay ${amount ? `${amount} ` : ""}for ${name} ${inDays(n)}`,
          detail: tr("bookings.alerts.paymentDetail", { status: extrasOf(b).paymentStatus === "pay_at_property" ? tr("enums.paymentStatus.pay_at_property") : tr("enums.paymentStatus.deposit"), date: fmtDate(due.due, "EEE d MMM") }),
          href: "/bookings",
          action: tr("common.bookings"),
        });
      }
    }

    const cancel = cancelState(b, item.zones, now);
    if (cancel && cancel.tone !== "expired" && cancel.daysLeft <= cancelLead) {
      out.push({
        id: `cancel-${b.id}`,
        level: "warning",
        kind: "booking",
        title: `Free cancellation for ${name} ends ${cancel.daysLeft <= 1 ? "within a day" : `in ${tr("units.days", { count: cancel.daysLeft })}`}`,
        detail: tr("bookings.alerts.freeCancelDetail", { date: fmtDate(cancel.until.slice(0, 10), "EEE d MMM"), time: cancel.until.slice(11, 16) }),
        href: "/bookings",
        action: tr("common.bookings"),
      });
    }

    const w = checkInWindow(b, item.zones);
    if (w && now >= w.opens && now < w.departs) {
      const route = [b.from_label, b.to_label].filter(Boolean).join(" → ");
      out.push({
        id: `checkin-${b.id}`,
        level: "info",
        kind: "booking",
        title: tr("bookings.alerts.checkInOpen", { title: b.title }),
        detail: [route, `departs ${fmtDate(b.start_at!.slice(0, 10), "EEE d MMM")} ${clock(b.start_at)}${item.zones.start ? ` ${zoneLabel(item.zones.start)}` : ""}`].filter(Boolean).join(" · "),
        href: w.url,
        action: w.known ? tr("bookings.alerts.checkIn") : tr("bookings.alerts.findCheckIn"),
      });
    }
  }
  return out;
}

/** Flights whose check-in opens in the next two days or is open now: what the browser notifier watches. */
export function upcomingCheckIns(list: AlertBooking[], now: Date) {
  return list.flatMap((item) => {
    const w = checkInWindow(item.booking, item.zones);
    if (!w || now >= w.departs || w.opens.getTime() - now.getTime() > 2 * DAY) return [];
    return [{ id: item.booking.id, title: item.booking.title, opens: w.opens.getTime(), departs: w.departs.getTime(), url: w.url }];
  });
}


