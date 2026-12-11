"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { Controller, useFormContext } from "react-hook-form";
import { Ticket } from "lucide-react";
import type { Booking } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ChoiceChips } from "@/components/forms/form-bits";
import { TransportField } from "@/components/route/transport-field";

/** The form fields of one structured "How do I get here" leg: the same on a country stop and on a city. */
export type LegFormValues = {
  transport_mode: string | null | undefined;
  transport_note: string | null | undefined;
  transport_from: string | null | undefined;
  transport_to: string | null | undefined;
  transport_carrier: string | null | undefined;
  transport_number: string | null | undefined;
  transport_depart_date: string | null | undefined;
  transport_depart_time: string | null | undefined;
  transport_arrive_time: string | null | undefined;
  transport_price: string | number | null | undefined;
  transport_booked: boolean | undefined;
};

const BOOKED_OPTIONS = [
  { value: "no" as const, get label() { return tr("enums.bookingStatus.notBooked"); } },
  { value: "yes" as const, get label() { return tr("enums.bookingStatus.booked"); } },
];

/** Needs a surrounding react-hook-form `FormProvider`. */
export function LegSection({
  baseCurrency,
  isFirst,
  previousStop,
  linked,
  pending,
  onCreateBooking,
  onOpenBooking,
}: {
  baseCurrency: string;
  isFirst?: boolean;
  previousStop?: string | null;
  /** The booking linked to this leg, if any. */
  linked: Booking | null;
  pending: boolean;
  onCreateBooking: () => void;
  onOpenBooking: () => void;
}) {
  const t = useTranslations();
  const { register, control, formState } = useFormContext<LegFormValues>();
  const errors = formState.errors;
  return (
    <Controller
      control={control}
      name="transport_mode"
      render={({ field }) => (
        <TransportField
          value={field.value}
          onChange={(v) => field.onChange(v ?? "")}
          noteProps={{ ...register("transport_note"), maxLength: 500 }}
          isFirst={isFirst}
          previousStop={previousStop}
          noteLabel={t("countries.editDialog.legNotes")}
          notePlaceholder={t("countries.editDialog.legNotesPlaceholder")}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("common.from")} htmlFor="leg-from" error={errors.transport_from?.message}>
              <Input id="leg-from" placeholder={t("countries.editDialog.cityOrAirport")} maxLength={160} {...register("transport_from")} />
            </Field>
            <Field label={t("common.to")} htmlFor="leg-to" error={errors.transport_to?.message}>
              <Input id="leg-to" placeholder={t("countries.editDialog.cityOrAirport")} maxLength={160} {...register("transport_to")} />
            </Field>
            <Field label={t("countries.editDialog.carrier")} htmlFor="leg-carrier">
              <Input id="leg-carrier" placeholder={t("countries.editDialog.carrierPlaceholder")} maxLength={80} {...register("transport_carrier")} />
            </Field>
            <Field label={t("countries.editDialog.number")} htmlFor="leg-number">
              <Input id="leg-number" placeholder={t("countries.editDialog.numberPlaceholder")} maxLength={40} {...register("transport_number")} />
            </Field>
            <Field label={t("countries.editDialog.departureDate")} htmlFor="leg-date" error={errors.transport_depart_date?.message} className="col-span-2">
              <Input id="leg-date" type="date" {...register("transport_depart_date")} />
            </Field>
            <Field label={t("countries.editDialog.departureTime")} htmlFor="leg-dep" error={errors.transport_depart_time?.message}>
              <Input id="leg-dep" type="time" {...register("transport_depart_time")} />
            </Field>
            <Field label={t("countries.editDialog.arrivalTime")} htmlFor="leg-arr" error={errors.transport_arrive_time?.message}>
              <Input id="leg-arr" type="time" {...register("transport_arrive_time")} />
            </Field>
            <Field label={t("countries.editDialog.price", { currency: baseCurrency })} htmlFor="leg-price" error={errors.transport_price?.message}>
              <Input id="leg-price" inputMode="decimal" placeholder="180" {...register("transport_price")} />
            </Field>
            <Field label={t("countries.editDialog.booking")}>
              <Controller
                control={control}
                name="transport_booked"
                render={({ field: booked }) => <ChoiceChips name="Booking status" value={booked.value ? "yes" : "no"} onChange={(v) => booked.onChange(v === "yes")} options={BOOKED_OPTIONS} />}
              />
            </Field>
          </div>
          {linked ? (
            <div className="flex items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm">
              <Ticket className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate">{linked.title}</span>
              <Button variant="secondary" size="sm" onClick={onOpenBooking}>
                {t("countries.editDialog.openBooking")}
              </Button>
            </div>
          ) : (
            <Button variant="secondary" className="self-start" disabled={pending} onClick={onCreateBooking}>
              <Ticket /> {t("countries.editDialog.createBooking")}
            </Button>
          )}
        </TransportField>
      )}
    />
  );
}
