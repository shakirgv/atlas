"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState, useTransition } from "react";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { CircleCheck, CircleDashed, Heart, TriangleAlert } from "lucide-react";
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
import { LegSection } from "@/components/route/leg-fields";
import { BookingDialog } from "@/components/forms/booking-dialog";

type In = z.input<typeof tripCountrySchema>;
type Out = z.output<typeof tripCountrySchema>;

export const GEO_STATUS_OPTIONS = [
  { value: "wishlist" as const, get label() { return tr("enums.geoStatus.wishlist"); }, icon: Heart, color: "var(--wishlist)" },
  { value: "planned" as const, get label() { return tr("enums.geoStatus.planned"); }, icon: CircleDashed, color: "var(--planned)" },
  { value: "visited" as const, get label() { return tr("enums.geoStatus.visited"); }, icon: CircleCheck, color: "var(--visited)" },
];

/** A country's status follows its dates, so only these two are ever chosen by hand. */
const CHOOSABLE_STATUS = GEO_STATUS_OPTIONS.filter((o) => o.value !== "visited");
export const CHOOSABLE_GEO_STATUS_OPTIONS = CHOOSABLE_STATUS;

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
  const t = useTranslations();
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
      toast.success(t("common.saved"));
      onOpenChange(false);
      onSaved?.(v.status);
    }),
  );
  const onCreateBooking = handleSubmit((v) =>
    start(async () => {
      const res = await createLegBooking(country.id, v);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("countries.editDialog.bookingCreated"));
      onOpenChange(false);
      onSaved?.(v.status);
    }),
  );

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("countries.editDialog.title", { name })}
      description={t("countries.editDialog.description")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <SubmitButton form="country-form" pending={pending}>
            {t("common.save")}
          </SubmitButton>
        </>
      }
    >
      <FormProvider {...form}>
      <form id="country-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2">
        <Field label={t("countries.editDialog.dates")} htmlFor="c-dates" error={formState.errors.depart_date?.message ?? formState.errors.arrive_date?.message} hint={stay || undefined}>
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
                {w.kind === "outside" ? t("countries.editDialog.outsideTrip", { range: fmtRange(context?.tripStart ?? null, context?.tripEnd ?? null) }) : t("countries.editDialog.overlaps", { country: w.name ?? "", range: fmtRange(w.start ?? null, w.end ?? null) })}
              </li>
            ))}
          </ul>
        )}
        {arrive && depart ? (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm text-muted">{t("countries.editDialog.statusFromDates")}</p>
        ) : (
          <Field label={t("entry.table.colStatus")} hint={country.status === "visited" ? t("countries.editDialog.visitedWithoutDates") : undefined}>
            <Controller control={control} name="status" render={({ field }) => <ChoiceChips name="Status" value={field.value} onChange={field.onChange} options={CHOOSABLE_STATUS} />} />
          </Field>
        )}
        <LegSection baseCurrency={baseCurrency} isFirst={country.order_index === 0} linked={linked} pending={pending} onCreateBooking={() => onCreateBooking()} onOpenBooking={() => setBooking("open")} />
        <Field label={t("countries.editDialog.budgetCap", { currency: baseCurrency })} htmlFor="c-budget" error={formState.errors.budget?.message} hint={t("countries.editDialog.budgetCapHint")}>
          <Input id="c-budget" inputMode="decimal" placeholder="2500" {...register("budget")} />
        </Field>
      </form>
      </FormProvider>
      {booking && linked && <BookingDialog open onOpenChange={(o) => !o && setBooking(null)} booking={linked} />}
    </ResponsiveDialog>
  );
}
