"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { CalendarRange, TriangleAlert } from "lucide-react";
import { createCityLegBooking, updateCity } from "@/actions/cities";
import { citySchema, type z } from "@/lib/validation";
import type { Booking, City } from "@/lib/types";
import { cityStayIssues, type CityRange } from "@/lib/city-stay";
import { fmtDate, fmtRange } from "@/lib/dates";
import { daysNightsText } from "@/lib/stay";
import { formatMoney } from "@/lib/money";
import { useWorkspace } from "@/components/shell/workspace";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { DateRangePicker } from "@/components/forms/date-range-picker";
import { ChoiceChips, MoreDetails, SubmitButton } from "@/components/forms/form-bits";
import { BookingDialog } from "@/components/forms/booking-dialog";
import { CHOOSABLE_GEO_STATUS_OPTIONS } from "@/components/countries/country-edit-dialog";
import { LegSection } from "@/components/route/leg-fields";

type In = z.input<typeof citySchema>;
type Out = z.output<typeof citySchema>;

/** What the dialog checks the dates against: the country stop the city sits in, and the stop's other cities. */
export type CityEditContext = {
  parent: { arrive: string | null; depart: string | null };
  others: CityRange[];
  baseCurrency: string;
  /** The booking linked to the way in, if any. */
  booking: Booking | null;
};

export function CityEditDialog({
  open,
  onOpenChange,
  city,
  previousStop,
  isFirstStop,
  context,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  city: City;
  previousStop: string | null;
  isFirstStop: boolean;
  context: CityEditContext;
}) {
  const tx = useTranslations();
  const [pending, start] = useTransition();
  const [booking, setBooking] = useState<"open" | null>(null);
  const form = useForm<In, unknown, Out>({
    resolver: zodResolver(citySchema),
    values: {
      name: city.name,
      status: city.status as Out["status"],
      arrive_date: city.arrive_date ?? "",
      depart_date: city.depart_date ?? "",
      notes: city.notes ?? "",
      lat: city.lat,
      lng: city.lng,
      timezone: city.timezone ?? "",
      transport_mode: (city.transport_mode ?? "") as In["transport_mode"],
      transport_note: city.transport_note ?? "",
      transport_from: city.transport_from ?? "",
      transport_to: city.transport_to ?? "",
      transport_carrier: city.transport_carrier ?? "",
      transport_number: city.transport_number ?? "",
      transport_depart_date: city.transport_depart_date ?? "",
      transport_depart_time: city.transport_depart_time ?? "",
      transport_arrive_time: city.transport_arrive_time ?? "",
      transport_price: city.transport_price ?? "",
      transport_booked: Boolean(city.transport_booked),
    },
  });
  const { register, handleSubmit, control, formState, watch, setValue } = form;
  const [arrive, depart] = [watch("arrive_date") ?? "", watch("depart_date") ?? ""];
  const length = arrive && depart && depart >= arrive ? daysNightsText(arrive, depart) : "";
  const issues = cityStayIssues({ start: arrive, end: depart }, context.parent, context.others);
  const linked = context.booking;
  const dated = Boolean(arrive && depart);
  const outside = issues.outside ? tr("cities.editDialog.outside", { range: fmtRange(issues.outside.start, issues.outside.end) }) : null;

  const ws = useWorkspace();
  const onSubmit = handleSubmit((v) => {
    if (issues.outside) return void toast.error(outside!);
    start(async () => {
      const res = await updateCity(city.id, v);
      if (!res.ok) return void toast.error(res.error);
      const perDay = res.data?.perDay;
      if (perDay) {
        const delta = perDay.deltaBase;
        toast.success(tx("cities.editDialog.saved"), {
          description: `${perDay.count === 1 ? "1 per-day estimate" : `${perDay.count} per-day estimates`} updated for the new dates (${delta >= 0 ? "+" : "−"}${formatMoney(Math.abs(delta), ws.baseCurrency)}).`,
        });
      } else toast.success(tx("cities.editDialog.saved"));
      onOpenChange(false);
    });
  });
  const onCreateBooking = handleSubmit((v) =>
    start(async () => {
      const res = await createCityLegBooking(city.id, v);
      if (!res.ok) return void toast.error(res.error);
      toast.success(tx("cities.editDialog.bookingCreated"));
      onOpenChange(false);
    }),
  );

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={tx("cities.editDialog.title", { city: city.name })}
      description={tx("cities.editDialog.statusHint")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {tx("common.cancel")}
          </Button>
          <SubmitButton form="city-form" pending={pending} disabled={pending || Boolean(issues.outside)}>
            {tx("common.save")}
          </SubmitButton>
        </>
      }
    >
      <FormProvider {...form}>
        <form id="city-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2">
          <Field label={tx("cities.editDialog.name")} htmlFor="city-name" error={formState.errors.name?.message}>
            <Input id="city-name" {...register("name")} />
          </Field>
          <Field label={tx("cities.editDialog.dates")} htmlFor="city-dates" error={outside ?? formState.errors.depart_date?.message ?? formState.errors.arrive_date?.message} hint={length || undefined}>
            <DateRangePicker
              id="city-dates"
              value={{ start: arrive, end: depart }}
              min={context.parent.arrive ?? undefined}
              max={context.parent.depart ?? undefined}
              onChange={(r) => {
                setValue("arrive_date", r.start, { shouldDirty: true });
                setValue("depart_date", r.end, { shouldDirty: true });
              }}
            />
          </Field>
          {context.parent.arrive && context.parent.depart && (
            <p className="-mt-2 flex items-center gap-1.5 text-xs text-muted">
              <CalendarRange className="size-3.5 shrink-0" /> {tx("cities.editDialog.allowedRange", { range: fmtRange(context.parent.arrive, context.parent.depart) })}
            </p>
          )}
          {(issues.overlaps.length > 0 || issues.travelDays.length > 0) && (
            <ul className="flex flex-col gap-1 rounded-xl bg-planned-soft px-3 py-2 text-sm" role="status">
              {issues.overlaps.map((o) => (
                <li key={o.name} className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-planned" />
                  {tr("cities.editDialog.overlaps", { name: o.name, range: fmtRange(o.start, o.end) })}
                </li>
              ))}
              {issues.travelDays.map((t) => (
                <li key={t.name} className="flex items-start gap-2">
                  <CalendarRange className="mt-0.5 size-4 shrink-0 text-accent" />
                  {tr("cities.editDialog.travelDayFine", { date: fmtDate(t.date, "d MMM"), name: t.name })}
                </li>
              ))}
            </ul>
          )}
          {dated ? (
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-muted">{tx("cities.editDialog.statusAuto")}</p>
          ) : (
            <Field label={tx("cities.editDialog.status")} hint={city.status === "visited" ? tx("cities.editDialog.statusVisitedNoDates") : undefined}>
              <Controller control={control} name="status" render={({ field }) => <ChoiceChips name="Status" value={field.value} onChange={field.onChange} options={CHOOSABLE_GEO_STATUS_OPTIONS} />} />
            </Field>
          )}
          <LegSection baseCurrency={context.baseCurrency} isFirst={isFirstStop} previousStop={previousStop} linked={linked} pending={pending} onCreateBooking={() => onCreateBooking()} onOpenBooking={() => setBooking("open")} />
          <MoreDetails label={tx("cities.editDialog.coordinates")}>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tx("cities.editDialog.latitude")} htmlFor="city-lat" error={formState.errors.lat?.message}>
                <Input id="city-lat" inputMode="decimal" {...register("lat")} />
              </Field>
              <Field label={tx("cities.editDialog.longitude")} htmlFor="city-lng" error={formState.errors.lng?.message}>
                <Input id="city-lng" inputMode="decimal" {...register("lng")} />
              </Field>
            </div>
            <Field label={tx("cities.editDialog.timeZone")} htmlFor="city-tz" error={formState.errors.timezone?.message} hint={tx("cities.editDialog.timeZoneHint")}>
              <Input id="city-tz" placeholder="Asia/Tokyo" {...register("timezone")} />
            </Field>
          </MoreDetails>
        </form>
      </FormProvider>
      {booking && linked && <BookingDialog open onOpenChange={(o) => !o && setBooking(null)} booking={linked} />}
    </ResponsiveDialog>
  );
}
