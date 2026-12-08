"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { CircleCheck, Compass, Plane, Sparkles, User } from "lucide-react";
import { createTrip, updateTrip } from "@/actions/trips";
import { tripSchema, type z } from "@/lib/validation";
import type { Trip } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { ChoiceChips, MoreDetails, SubmitButton } from "./form-bits";

type In = z.input<typeof tripSchema>;
type Out = z.output<typeof tripSchema>;

const STATUS_OPTIONS = [
  { value: "planning" as const, label: "Planning", icon: Compass, color: "var(--planned)" },
  { value: "ongoing" as const, label: "Ongoing", icon: Plane, color: "var(--accent)" },
  { value: "completed" as const, label: "Completed", icon: CircleCheck, color: "var(--visited)" },
];

export function TripDialog({ open, onOpenChange, trip, draft }: { open: boolean; onOpenChange: (o: boolean) => void; trip?: Trip | null; draft?: { title?: string; description?: string | null; start_date?: string | null; end_date?: string | null; status?: string } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const form = useForm<In, unknown, Out>({
    resolver: zodResolver(tripSchema),
    values: {
      title: trip?.title ?? draft?.title ?? "",
      description: trip?.description ?? draft?.description ?? "",
      status: (trip?.status as Out["status"]) ?? (draft?.status as Out["status"] | undefined) ?? "planning",
      start_date: trip?.start_date ?? draft?.start_date ?? "",
      end_date: trip?.end_date ?? draft?.end_date ?? "",
      total_budget: trip?.total_budget ?? "",
      travellers: trip?.travellers ?? null,
    },
  });
  const { register, handleSubmit, control, formState } = form;

  const onSubmit = handleSubmit((values) =>
    start(async () => {
      const res = trip ? await updateTrip(trip.id, values) : await createTrip(values);
      if (!res.ok) return void toast.error(res.error);
      toast.success(trip ? "Trip updated" : "Trip created");
      onOpenChange(false);
      form.reset();
      if (!trip && res.data && typeof res.data === "object" && "id" in res.data) router.push(`/trips/${res.data.id}`);
    }),
  );

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={trip ? "Edit trip" : "New trip"}
      description={trip ? undefined : "Give it a name. You can add countries next."}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <SubmitButton form="trip-form" pending={pending}>
            {trip ? "Save changes" : "Create trip"}
          </SubmitButton>
        </>
      }
    >
      <form id="trip-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2">
        <Field label="Trip name" htmlFor="trip-title" error={formState.errors.title?.message}>
          <Input id="trip-title" placeholder="World Tour 2027" autoFocus {...register("title")} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start" htmlFor="trip-start" error={formState.errors.start_date?.message}>
            <Input id="trip-start" type="date" {...register("start_date")} />
          </Field>
          <Field label="End" htmlFor="trip-end" error={formState.errors.end_date?.message}>
            <Input id="trip-end" type="date" {...register("end_date")} />
          </Field>
        </div>
        <Controller
          control={control}
          name="status"
          render={({ field }) => {
            const dream = field.value === "dreaming";
            return (
              <>
                <label className="flex items-start justify-between gap-4 rounded-xl border border-border bg-surface-2 px-3 py-2.5">
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <Sparkles className="size-4" style={{ color: "var(--dream)" }} /> Dream trip
                    </span>
                    <span className="text-xs text-muted">Someday, not really planned. Its countries show as Dream on the map, hidden until you switch them on, and stay out of your totals.</span>
                  </span>
                  <Switch checked={dream} onCheckedChange={(on) => field.onChange(on ? "dreaming" : "planning")} aria-label="Dream trip" className="mt-0.5" />
                </label>
                {!dream && (
                  <Field label="Status">
                    <ChoiceChips name="Trip status" value={field.value ?? "planning"} onChange={field.onChange} options={STATUS_OPTIONS} />
                  </Field>
                )}
              </>
            );
          }}
        />
        <Controller
          control={control}
          name="travellers"
          render={({ field }) => (
            <label className="flex items-center justify-between gap-4 text-sm">
              <span className="flex items-center gap-1.5">
                <User className="size-4 text-muted" /> Travelling solo
              </span>
              <Switch checked={field.value === 1} onCheckedChange={(on) => field.onChange(on ? 1 : null)} aria-label="Travelling solo" />
            </label>
          )}
        />
        <MoreDetails defaultOpen={Boolean(trip?.description || trip?.total_budget)}>
          <Field label="Total budget (base currency)" htmlFor="trip-budget" error={formState.errors.total_budget?.message}>
            <Input id="trip-budget" inputMode="decimal" placeholder="12000" {...register("total_budget")} />
          </Field>
          <Field label="Description" htmlFor="trip-desc">
            <Textarea id="trip-desc" placeholder="What is this trip about?" {...register("description")} />
          </Field>
        </MoreDetails>
      </form>
    </ResponsiveDialog>
  );
}
