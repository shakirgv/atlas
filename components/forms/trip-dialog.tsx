"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Compass, Sparkles, User } from "lucide-react";
import { createTrip, tripBlueprint, updateTrip } from "@/actions/trips";
import { todayIso } from "@/lib/dates";
import { BUDGET_CATEGORIES, TEMPLATES, templateDates, type TemplateKey } from "@/lib/trip-templates";
import type { DraftStop } from "@/lib/trip-plan";
import { tripSchema, type z } from "@/lib/validation";
import type { ExpenseCategory, Trip } from "@/lib/types";
import { useAutoCover } from "@/hooks/use-auto-cover";
import { useWorkspace } from "@/components/shell/workspace";
import { Button } from "@/components/ui/button";
import { Field, Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox, FilterChip, Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { DateRangePicker } from "./date-range-picker";
import { ChoiceChips, MoreDetails, SubmitButton } from "./form-bits";
import { StopPicker } from "./stop-picker";

type In = z.input<typeof tripSchema>;
type Out = z.output<typeof tripSchema>;

const KINDS = [
  { value: "planning" as const, get label() { return tr("trips.status.planning"); }, icon: Compass, color: "var(--planned)" },
  { value: "dreaming" as const, get label() { return tr("trips.sections.dreaming"); }, icon: Sparkles, color: "var(--dream)" },
];

export function TripDialog({ open, onOpenChange, trip, draft }: { open: boolean; onOpenChange: (o: boolean) => void; trip?: Trip | null; draft?: { title?: string; description?: string | null; start_date?: string | null; end_date?: string | null; status?: string } }) {
  const tx = useTranslations();
  const router = useRouter();
  const ws = useWorkspace();
  const autoCover = useAutoCover();
  const [pending, start] = useTransition();
  const [template, setTemplate] = useState<TemplateKey>("blank");
  const [stops, setStops] = useState<DraftStop[]>([]);
  const [copyFrom, setCopyFrom] = useState("");
  const [copying, startCopy] = useTransition();
  const [packing, setPacking] = useState(false);
  const [lines, setLines] = useState<Partial<Record<ExpenseCategory, string>>>({});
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
  const { register, handleSubmit, control, formState, setValue, getValues } = form;
  const startDate = String(useWatch({ control, name: "start_date" }) ?? "");
  const endDate = String(useWatch({ control, name: "end_date" }) ?? "");
  const setDates = (from: string, to: string) => {
    setValue("start_date", from, { shouldDirty: true });
    setValue("end_date", to, { shouldDirty: true, shouldValidate: formState.isSubmitted });
  };

  const clear = () => {
    setStops([]);
    setCopyFrom("");
    setPacking(false);
    setLines({});
  };

  const choose = (key: TemplateKey) => {
    if (key === template) return;
    // Leaving a copy drops what the copy filled in.
    if (template === "copy" || key === "blank") {
      form.reset();
      clear();
    }
    setTemplate(key);
    setPacking(key === "twoweeks");
    if (key !== "twoweeks") setLines({});
    const days = TEMPLATES.find((t) => t.key === key)?.days;
    if (days) {
      const dates = templateDates(days, String(getValues("start_date") ?? ""), todayIso());
      setDates(dates.start, dates.end);
    }
  };

  const loadCopy = (id: string) => {
    setCopyFrom(id);
    if (!id) return;
    startCopy(async () => {
      const res = await tripBlueprint(id);
      if (!res.ok) return void toast.error(res.error);
      const source = res.data;
      if (!source) return;
      setValue("title", source.title);
      setValue("description", source.description);
      setValue("total_budget", source.total_budget ?? "");
      setValue("travellers", source.travellers);
      setDates(source.start_date, source.end_date);
      setStops(source.stops);
    });
  };

  const onSubmit = handleSubmit((values) =>
    start(async () => {
      if (trip) {
        const res = await updateTrip(trip.id, values);
        if (!res.ok) return void toast.error(res.error);
        toast.success(tx("trips.form.updated"));
        onOpenChange(false);
        return;
      }
      const budgetLines = BUDGET_CATEGORIES.flatMap((category) => {
        const amount = Number(String(lines[category] ?? "").replace(",", "."));
        return amount > 0 ? [{ category, amount }] : [];
      });
      const res = await createTrip(values, { stops, copyFrom: template === "copy" && copyFrom ? copyFrom : undefined, defaultPacking: packing, budgetLines });
      if (!res.ok) return void toast.error(res.error);
      toast.success(tx("trips.form.created"));
      onOpenChange(false);
      form.reset();
      clear();
      setTemplate("blank");
      if (!res.data) return;
      autoCover("country", res.data.countryIds);
      autoCover("city", res.data.cityIds);
      router.push(`/trips/${res.data.id}`);
    }),
  );

  const hint = TEMPLATES.find((t) => t.key === template)?.hint;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={trip ? tx("trips.hero.edit") : tx("common.newTrip")}
      description={trip ? undefined : tx("trips.form.description")}
      className="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {tx("common.cancel")}
          </Button>
          <SubmitButton form="trip-form" pending={pending} disabled={copying}>
            {trip ? tx("common.saveChanges") : tx("trips.form.create")}
          </SubmitButton>
        </>
      }
    >
      <form id="trip-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2">
        {!trip && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={tx("trips.form.templateLabel")}>
              {TEMPLATES.filter((t) => t.key !== "copy" || ws.trips.length).map((t) => (
                <FilterChip key={t.key} active={template === t.key} onClick={() => choose(t.key)}>
                  {t.label}
                </FilterChip>
              ))}
            </div>
            {hint ? <p className="text-xs text-muted">{hint}</p> : null}
            {template === "copy" && (
              <NativeSelect aria-label={tx("trips.form.copyLabel")} value={copyFrom} onChange={(e) => loadCopy(e.target.value)} disabled={copying}>
                <option value="">{tx("trips.form.copyPlaceholder")}</option>
                {ws.trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </NativeSelect>
            )}
          </div>
        )}
        <Field label={tx("trips.form.name")} htmlFor="trip-title" error={formState.errors.title?.message}>
          <Input id="trip-title" placeholder={tx("trips.form.namePlaceholder")} autoFocus {...register("title")} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="trip-dates">{tx("common.dates")}</Label>
          {/* Remounted when a template or a copy moves the dates, so the calendar shows that month. */}
          <DateRangePicker key={`${template}-${copyFrom}-${copying}`} id="trip-dates" value={{ start: startDate, end: endDate }} onChange={(r) => setDates(r.start, r.end)} />
          {formState.errors.end_date?.message ? (
            <p className="text-xs text-danger" role="alert">
              {formState.errors.end_date.message}
            </p>
          ) : null}
        </div>
        <Controller
          control={control}
          name="status"
          render={({ field }) => {
            const dream = field.value === "dreaming";
            return (
              <Field label={tx("common.status")} hint={dream ? tx("trips.form.dreamHint") : tx("trips.form.statusHint")}>
                <ChoiceChips name="Trip status" value={dream ? "dreaming" : "planning"} onChange={field.onChange} options={KINDS} />
              </Field>
            );
          }}
        />
        {!trip && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="trip-countries">{tx("common.countries")}</Label>
            <StopPicker stops={stops} onChange={setStops} />
            {stops.length > 0 && startDate && endDate ? <p className="text-xs text-muted">{tx("trips.form.countriesHint")}</p> : null}
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor="trip-budget">{tx("trips.form.totalBudget", { currency: ws.baseCurrency })}</Label>
            <Link href="/settings/account#profile" onClick={() => onOpenChange(false)} className="text-xs font-medium text-accent">
              {tx("trips.form.changeInSettings")}
            </Link>
          </div>
          <Input id="trip-budget" inputMode="decimal" placeholder="3500" {...register("total_budget")} />
          {formState.errors.total_budget?.message ? (
            <p className="text-xs text-danger" role="alert">
              {formState.errors.total_budget.message}
            </p>
          ) : null}
        </div>
        {!trip && template === "twoweeks" && (
          <fieldset className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2 p-3">
            <legend className="px-1 text-[13px] font-medium">{tx("trips.form.budgetCategories", { currency: ws.baseCurrency })}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {BUDGET_CATEGORIES.map((c) => (
                <label key={c} className="flex flex-col gap-1 text-xs capitalize text-muted">
                  {c}
                  <Input inputMode="decimal" placeholder="0" value={lines[c] ?? ""} onChange={(e) => setLines((l) => ({ ...l, [c]: e.target.value }))} />
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={packing} onCheckedChange={(v) => setPacking(v === true)} /> {tx("trips.form.addPackingList")}
            </label>
          </fieldset>
        )}
        <Controller
          control={control}
          name="travellers"
          render={({ field }) => (
            <label className="flex items-center justify-between gap-4 text-sm">
              <span className="flex items-center gap-1.5">
                <User className="size-4 text-muted" /> {tx("trips.form.solo")}
              </span>
              <Switch checked={field.value === 1} onCheckedChange={(on) => field.onChange(on ? 1 : null)} aria-label={tx("trips.form.solo")} />
            </label>
          )}
        />
        <MoreDetails defaultOpen={Boolean(trip?.description || draft?.description)}>
          <Field label={tx("common.description")} htmlFor="trip-desc">
            <Textarea id="trip-desc" placeholder={tx("trips.form.descriptionPlaceholder")} {...register("description")} />
          </Field>
        </MoreDetails>
      </form>
    </ResponsiveDialog>
  );
}
