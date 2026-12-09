"use client";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { CircleCheck, CircleDashed, Heart, Ticket, TriangleAlert } from "lucide-react";
import { createLegBooking, updateTripCountry } from "@/actions/countries";
import { tripCountrySchema, type z } from "@/lib/validation";
import type { Booking, TripCountry } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { DateRangePicker } from "@/components/forms/date-range-picker";
import { fmtRange, stayLabel } from "@/lib/dates";
import { stayWarnings } from "@/lib/country-leg";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { ChoiceChips, SubmitButton } from "@/components/forms/form-bits";
import { TransportField } from "@/components/route/transport-field";
import { BookingDialog } from "@/components/forms/booking-dialog";

type In = z.input<typeof tripCountrySchema>;
type Out = z.output<typeof tripCountrySchema>;

export const GEO_STATUS_OPTIONS = [
  { value: "wishlist" as const, label: "Wishlist", icon: Heart, color: "var(--wishlist)" },
  { value: "planned" as const, label: "Planned", icon: CircleDashed, color: "var(--planned)" },
  { value: "visited" as const, label: "Visited", icon: CircleCheck, color: "var(--visited)" },
];

/** A country's status follows its dates, so only these two are ever chosen by hand. */
const CHOOSABLE_STATUS = GEO_STATUS_OPTIONS.filter((o) => o.value !== "visited");

const BOOKED_OPTIONS = [
  { value: "no" as const, label: "Not booked" },
  { value: "yes" as const, label: "Booked" },
];

/** What the dialog checks the dates against: the trip's span and the trip's other stops. */
export type CountryEditContext = {
  tripStart: string | null;
  tripEnd: string | null;
  others: { id: string; name: string; arrive_date: string | null; depart_date: string | null }[];
  /** The booking linked to the way in, if any. */
  booking: Booking | null;
};

export function CountryEditDialog({
  open,
  onOpenChange,
  country,
  name,
  baseCurrency,
  onSaved,
  context,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  country: TripCountry;
  name: string;
  baseCurrency: string;
  onSaved?: (status: Out["status"]) => void;
  context?: CountryEditContext;
}) {
  const [pending, start] = useTransition();
  const [booking, setBooking] = useState<"open" | null>(null);
  const form = useForm<In, unknown, Out>({
    resolver: zodResolver(tripCountrySchema),
    values: {
      status: country.status as Out["status"],
      arrive_date: country.arrive_date ?? "",
      depart_date: country.depart_date ?? "",
      budget: country.budget ?? "",
      notes: country.notes ?? "",
      transport_mode: (country.transport_mode ?? "") as In["transport_mode"],
      transport_note: country.transport_note ?? "",
      transport_from: country.transport_from ?? "",
      transport_to: country.transport_to ?? "",
      transport_carrier: country.transport_carrier ?? "",
      transport_number: country.transport_number ?? "",
      transport_depart_date: country.transport_depart_date ?? "",
      transport_depart_time: country.transport_depart_time ?? "",
      transport_arrive_time: country.transport_arrive_time ?? "",
      transport_price: country.transport_price ?? "",
      transport_booked: Boolean(country.transport_booked),
    },
  });
  const { register, handleSubmit, control, formState, watch, setValue } = form;
  const [arrive, depart] = [watch("arrive_date") ?? "", watch("depart_date") ?? ""];
  const stay = depart >= arrive ? stayLabel(arrive, depart) : "";
  const warnings = stayWarnings({ start: arrive, end: depart }, { tripStart: context?.tripStart ?? null, tripEnd: context?.tripEnd ?? null, others: context?.others ?? [] });
  const linked = context?.booking ?? null;

  const onSubmit = handleSubmit((v) =>
    start(async () => {
      const res = await updateTripCountry(country.id, v);
      if (!res.ok) return void toast.error(res.error);
      toast.success("Saved");
      onOpenChange(false);
      onSaved?.(v.status);
    }),
  );
  const onCreateBooking = handleSubmit((v) =>
    start(async () => {
      const res = await createLegBooking(country.id, v);
      if (!res.ok) return void toast.error(res.error);
      toast.success("Booking created and linked");
      onOpenChange(false);
      onSaved?.(v.status);
    }),
  );

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Edit ${name}`}
      description="The status follows the dates: Planned before the trip, Ongoing during it, Visited after it. Without dates you choose Wishlist or Planned."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <SubmitButton form="country-form" pending={pending}>
            Save
          </SubmitButton>
        </>
      }
    >
      <form id="country-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2">
        <Field label="Dates" htmlFor="c-dates" error={formState.errors.depart_date?.message ?? formState.errors.arrive_date?.message} hint={stay || undefined}>
          <DateRangePicker
            id="c-dates"
            value={{ start: arrive, end: depart }}
            min={context?.tripStart ?? undefined}
            max={context?.tripEnd ?? undefined}
            onChange={(r) => {
              setValue("arrive_date", r.start, { shouldDirty: true });
              setValue("depart_date", r.end, { shouldDirty: true });
            }}
          />
        </Field>
        {warnings.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-xl bg-planned-soft px-3 py-2 text-sm" role="status">
            {warnings.map((w, i) => (
              <li key={i} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-planned" />
                {w.kind === "outside" ? `These dates are outside the trip (${fmtRange(context?.tripStart ?? null, context?.tripEnd ?? null)}).` : `Overlaps ${w.name} (${fmtRange(w.start ?? null, w.end ?? null)}).`}
              </li>
            ))}
          </ul>
        )}
        {arrive && depart ? (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-muted">The status is set from these dates.</p>
        ) : (
          <Field label="Status" hint={country.status === "visited" ? "Marked as visited without dates. Choose a status to undo it." : undefined}>
            <Controller control={control} name="status" render={({ field }) => <ChoiceChips name="Status" value={field.value} onChange={field.onChange} options={CHOOSABLE_STATUS} />} />
          </Field>
        )}
        <Controller
          control={control}
          name="transport_mode"
          render={({ field }) => (
            <TransportField value={field.value} onChange={(v) => field.onChange(v ?? "")} noteProps={{ ...register("transport_note"), maxLength: 500 }} isFirst={country.order_index === 0} noteLabel="Leg notes" notePlaceholder="Notes, e.g. seat 14A, baggage included">
              <div className="grid grid-cols-2 gap-3">
                <Field label="From" htmlFor="leg-from" error={formState.errors.transport_from?.message}>
                  <Input id="leg-from" placeholder="City or airport" maxLength={160} {...register("transport_from")} />
                </Field>
                <Field label="To" htmlFor="leg-to" error={formState.errors.transport_to?.message}>
                  <Input id="leg-to" placeholder="City or airport" maxLength={160} {...register("transport_to")} />
                </Field>
                <Field label="Carrier" htmlFor="leg-carrier">
                  <Input id="leg-carrier" placeholder="e.g. Aeroflot" maxLength={80} {...register("transport_carrier")} />
                </Field>
                <Field label="Number" htmlFor="leg-number">
                  <Input id="leg-number" placeholder="Flight or train no." maxLength={40} {...register("transport_number")} />
                </Field>
                <Field label="Departure date" htmlFor="leg-date" error={formState.errors.transport_depart_date?.message} className="col-span-2">
                  <Input id="leg-date" type="date" {...register("transport_depart_date")} />
                </Field>
                <Field label="Departure time" htmlFor="leg-dep" error={formState.errors.transport_depart_time?.message}>
                  <Input id="leg-dep" type="time" {...register("transport_depart_time")} />
                </Field>
                <Field label="Arrival time" htmlFor="leg-arr" error={formState.errors.transport_arrive_time?.message}>
                  <Input id="leg-arr" type="time" {...register("transport_arrive_time")} />
                </Field>
                <Field label={`Price (${baseCurrency})`} htmlFor="leg-price" error={formState.errors.transport_price?.message}>
                  <Input id="leg-price" inputMode="decimal" placeholder="180" {...register("transport_price")} />
                </Field>
                <Field label="Booking">
                  <Controller
                    control={control}
                    name="transport_booked"
                    render={({ field }) => <ChoiceChips name="Booking status" value={field.value ? "yes" : "no"} onChange={(v) => field.onChange(v === "yes")} options={BOOKED_OPTIONS} />}
                  />
                </Field>
              </div>
              {linked ? (
                <div className="flex items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm">
                  <Ticket className="size-4 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 truncate">{linked.title}</span>
                  <Button variant="secondary" size="sm" onClick={() => setBooking("open")}>
                    Open booking
                  </Button>
                </div>
              ) : (
                <Button variant="secondary" className="self-start" disabled={pending} onClick={() => onCreateBooking()}>
                  <Ticket /> Create booking
                </Button>
              )}
            </TransportField>
          )}
        />
        <Field label={`Budget cap (${baseCurrency})`} htmlFor="c-budget" error={formState.errors.budget?.message} hint="Optional. Shows a progress bar on the budget page.">
          <Input id="c-budget" inputMode="decimal" placeholder="2500" {...register("budget")} />
        </Field>
      </form>
      {booking && linked && <BookingDialog open onOpenChange={(o) => !o && setBooking(null)} booking={linked} />}
    </ResponsiveDialog>
  );
}
