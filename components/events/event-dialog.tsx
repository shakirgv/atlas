"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { createEvent, updateEvent } from "@/actions/events";
import { CATEGORY_LABEL, EVENT_CATEGORIES, hhmm, type EventCategory, type EventView } from "@/lib/events/model";
import { useGeocode } from "@/hooks/use-geocode";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";

export type EventCity = { id: string; name: string; tripId: string; tripTitle: string; countryCode: string; lat: number | null; lng: number | null };

/** "Add event" and "Edit event": title, category, dates and times, city, venue (with a place search), link, price, notes. */
export function EventDialog({ open, onOpenChange, event, cities, defaults }: { open: boolean; onOpenChange: (o: boolean) => void; event: EventView | null; cities: EventCity[]; defaults?: { cityId?: string | null; date?: string | null } }) {
  const tx = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<EventCategory>("other");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [cityId, setCityId] = useState("");
  const [venue, setVenue] = useState("");
  const [venueOpen, setVenueOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      setTitle(event?.title ?? "");
      setCategory(event?.category ?? "other");
      setStartDate(event?.startDate ?? defaults?.date ?? "");
      setEndDate(event?.endDate ?? "");
      setStartTime(hhmm(event?.startTime) ?? "");
      setEndTime(hhmm(event?.endTime) ?? "");
      setCityId(event?.cityId ?? defaults?.cityId ?? "");
      setVenue(event?.venue ?? "");
      setUrl(event?.url ?? "");
      setPrice(event?.price != null ? String(event.price) : "");
      setCurrency(event?.currency ?? "");
      setNotes(event?.notes ?? "");
    }, 0);
    return () => clearTimeout(t);
  }, [open, event, defaults?.cityId, defaults?.date]);

  const city = cities.find((c) => c.id === cityId) ?? null;
  const near = city?.lat != null && city.lng != null ? { lat: city.lat, lng: city.lng } : null;
  const { results } = useGeocode(venue, { near, country: city?.countryCode ?? null, poi: Boolean(near), enabled: venueOpen && venue.trim().length >= 2 });

  const submit = () =>
    start(async () => {
      const input = {
        title,
        category,
        startDate,
        endDate: endDate || null,
        startTime: startTime || null,
        endTime: endTime || null,
        cityId: cityId || null,
        venue: venue || null,
        url: url || null,
        price: price.trim() ? Number(price) : null,
        currency: currency || null,
        notes: notes || null,
      };
      if (input.price !== null && !Number.isFinite(input.price)) return void toast.error(tx("events.priceNumber"));
      const res = event ? await updateEvent(event.id, input) : await createEvent(input);
      if (!res.ok) return void toast.error(res.error);
      toast.success(event ? tx("events.eventSaved") : tx("events.eventAdded"));
      onOpenChange(false);
      router.refresh();
    });

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={event ? tx("events.editEvent") : tx("events.addEvent")}
      className="sm:max-w-lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {tx("common.cancel")}
          </Button>
          <Button onClick={submit} disabled={pending || !title.trim() || !startDate}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {event ? tx("common.save") : tx("events.addEvent")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx("events.fieldTitle")} className="sm:col-span-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Kazan Jazz Festival" autoFocus maxLength={200} />
        </Field>
        <Field label={tx("events.category")}>
          <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as EventCategory)}>
            {EVENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={tx("events.city")}>
          <NativeSelect value={cityId} onChange={(e) => setCityId(e.target.value)}>
            <option value="">{tx("itinerary.day.noCity")}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.tripTitle}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={tx("events.starts")}>
          <div className="flex gap-2">
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label={tx("events.startDate")} />
            <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} aria-label={tx("events.startTime")} className="w-28" />
          </div>
        </Field>
        <Field label={tx("events.endsOptional")}>
          <div className="flex gap-2">
            <Input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} aria-label={tx("events.endDate")} />
            <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} aria-label={tx("events.endTime")} className="w-28" />
          </div>
        </Field>
        <Field label={tx("events.venue")} className="relative sm:col-span-2">
          <Input value={venue} onChange={(e) => setVenue(e.target.value)} onFocus={() => setVenueOpen(true)} onBlur={() => setTimeout(() => setVenueOpen(false), 150)} placeholder={tx("events.venuePlaceholder")} />
          {venueOpen && results.length ? (
            <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-[10px] border border-border bg-surface p-1 shadow-lg">
              {results.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="w-full rounded-[8px] px-2 py-1.5 text-start text-sm hover:bg-ink/5"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setVenue(r.name);
                      setVenueOpen(false);
                    }}
                  >
                    {r.name} <span className="text-muted">· {r.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </Field>
        <Field label={tx("events.link")} className="sm:col-span-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" />
        </Field>
        <Field label={tx("events.priceOptional")}>
          <Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="0" />
        </Field>
        <Field label={tx("events.currency")}>
          <Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 3))} placeholder="RUB" maxLength={3} />
        </Field>
        <Field label={tx("events.notes")} className="sm:col-span-2">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </Field>
      </div>
    </ResponsiveDialog>
  );
}
