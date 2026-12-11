"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { addEventToItinerary, createEventBooking, eventItineraryProposal, type DayOption } from "@/actions/events";
import type { EventView } from "@/lib/events/model";
import { fmtDate } from "@/lib/dates";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";

/**
 * "Add to itinerary": a proposal (day, time and length from the event) that I confirm. The new stop links to the
 * event. For an event that needs a ticket, "Create booking" makes a Tour booking from it as well.
 */
export function AddToItineraryDialog({ event, onClose }: { event: EventView | null; onClose: () => void }) {
  const tx = useTranslations();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [days, setDays] = useState<DayOption[]>([]);
  const [dayId, setDayId] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState("120");
  const [booking, setBooking] = useState(false);
  const [pending, start] = useTransition();
  const eventId = event?.id ?? null;

  useEffect(() => {
    if (!eventId) return;
    let live = true;
    const t = setTimeout(() => setLoading(true), 0);
    void eventItineraryProposal(eventId).then((res) => {
      if (!live) return;
      setLoading(false);
      if (!res.ok) return void toast.error(res.error);
      setDays(res.data.days);
      setDayId(res.data.dayId ?? "");
      setTime(res.data.startTime ?? "");
      setDuration(String(res.data.durationMinutes));
      setBooking(false);
    });
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [eventId]);

  if (!event) return null;
  const ticketed = event.source === "ticketmaster" || event.price !== null;
  const confirm = () =>
    start(async () => {
      const res = await addEventToItinerary(event.id, { dayId, startTime: time || null, durationMinutes: Number(duration) || 120 });
      if (!res.ok) return void toast.error(res.error);
      if (booking && !event.bookingId) {
        const b = await createEventBooking(event.id);
        if (!b.ok) toast.error(b.error);
      }
      toast.success(booking ? tx("events.addedWithBooking") : tx("events.addedToItinerary"));
      onClose();
      router.refresh();
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={tx("events.addToItinerary")}
      description={tx("events.addToItineraryDescription", { title: event.title })}
      className="sm:max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tx("common.cancel")}
          </Button>
          <Button onClick={confirm} disabled={pending || loading || !dayId}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {tx("events.confirm")}
          </Button>
        </>
      }
    >
      {loading ? (
        <p className="text-sm text-muted">{tx("events.addToItineraryDialog.findingDays")}</p>
      ) : !days.length ? (
        <p className="text-sm text-muted">No itinerary day of this trip falls on {fmtDate(event.startDate)}. Create the trip&apos;s days in the itinerary first, or check the event&apos;s dates.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx("events.day")} className="sm:col-span-2">
            <NativeSelect value={dayId} onChange={(e) => setDayId(e.target.value)}>
              {days.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                  {d.date ? ` · ${fmtDate(d.date)}` : ""}
                  {d.cityName ? ` · ${d.cityName}` : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={tx("events.time")}>
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label={tx("events.lengthMinutes")}>
            <Input type="number" min={5} max={1440} step={15} value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
          {ticketed && !event.bookingId ? (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox checked={booking} onCheckedChange={(v) => setBooking(v === true)} />
              {tx("events.alsoCreateBooking")}
            </label>
          ) : null}
        </div>
      )}
    </ResponsiveDialog>
  );
}
