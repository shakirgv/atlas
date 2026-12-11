"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState, useTransition } from "react";
import { CalendarPlus, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { generateDays } from "@/actions/itinerary";
import { fmtDate, fmtRange } from "@/lib/dates";
import { MAX_GENERATED_DAYS, previewMissingDays } from "@/lib/itinerary-days";
import type { ItineraryDay } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Stay = { id: string; arrive_date: string | null; depart_date: string | null };
type DayLite = Pick<ItineraryDay, "id" | "day_number" | "date" | "title" | "notes">;

/**
 * Creates a stay's days. With none yet it makes them straight away; once there are days it becomes "Generate missing days"
 * and shows the dates it would add first. It runs the same plan as `generateDays`, which never changes or deletes a day.
 */
export function GenerateDaysButton({
  country,
  days = [],
  dayIdsWithStops = [],
  variant = "primary",
}: {
  country: Stay;
  /** The stay's days. Given any, the button previews what it adds. */
  days?: DayLite[];
  dayIdsWithStops?: Iterable<string>;
  variant?: "primary" | "secondary";
}) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [count, setCount] = useState("3");
  const [open, setOpen] = useState(false);
  const hasDates = Boolean(country.arrive_date && country.depart_date);
  const withStops = useMemo(() => new Set(dayIdsWithStops), [dayIdsWithStops]);
  const preview = useMemo(
    () => (open && days.length ? previewMissingDays(country.arrive_date, country.depart_date, days, (d) => Boolean(d.title || d.notes || withStops.has(d.id))) : null),
    [open, days, country.arrive_date, country.depart_date, withStops],
  );

  const run = (blank?: number) =>
    start(async () => {
      const res = await generateDays(country.id, blank);
      if (!res.ok) return void toast.error(res.error);
      setOpen(false);
      if (res.data.created) toast.success(t("collections.addItem.added", { name: tr("units.days", { count: res.data.created }) }), { description: days.length ? t("itinerary.generate.unchanged") : undefined });
      else toast.success(t("itinerary.generate.noneMissing"));
    });

  if (hasDates && !days.length) {
    return (
      <Button variant={variant} disabled={pending} onClick={() => run()}>
        {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("itinerary.generate.button")}
      </Button>
    );
  }

  const label = days.length ? "Generate missing days" : "Generate days";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant={variant}>
          {days.length ? <CalendarPlus /> : <Sparkles />} {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))]">
        {hasDates && preview ? (
          <div className="flex flex-col gap-3">
            <div>
              <p className="font-semibold">{t("itinerary.generate.buttonMissing")}</p>
              <p className="mt-0.5 text-sm text-muted">
                One day for each date from {fmtRange(country.arrive_date, country.depart_date)} that has none. Your {tr("units.days", { count: days.length })} and their stops stay as they are.
              </p>
            </div>
            {preview.tooLong ? (
              <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">{t("itinerary.generate.tooLong", { max: MAX_GENERATED_DAYS })}</p>
            ) : preview.dates.length ? (
              <>
                <div>
                  <p className="eyebrow mb-1.5">
                    {tr("units.dates", { count: preview.dates.length })} to add
                  </p>
                  <ul className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto" aria-label={t("itinerary.generate.datesToAdd")}>
                    {preview.dates.map((d) => (
                      <li key={d} className="num rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium">
                        {fmtDate(d, "EEE dd MMM")}
                      </li>
                    ))}
                  </ul>
                </div>
                {(preview.filled > 0 || preview.renumbered > 0) && (
                  <ul className="flex flex-col gap-1 text-xs text-muted">
                    {preview.filled > 0 && <li>{preview.filled === 1 ? t("itinerary.generateDaysButton.emptyDayNoDateTakes") : t("itinerary.generateDaysButton.emptyDaysNoDateTake", { filled: preview.filled })}</li>}
                    {preview.renumbered > 0 && <li>{t("itinerary.generate.renumber")}</li>}
                  </ul>
                )}
              </>
            ) : (
              <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">{t("itinerary.generate.nothingToAdd")}</p>
            )}
            <div className="flex justify-end gap-2">
              <PopoverClose asChild>
                <Button variant="ghost" size="sm">
                  {t("common.cancel")}
                </Button>
              </PopoverClose>
              <Button size="sm" disabled={pending || preview.tooLong || !preview.dates.length} onClick={() => run()}>
                {pending && <Loader2 className="animate-spin" />} {preview.dates.length ? t("shell.search.addNamed", { name: tr("units.days", { count: preview.dates.length }) }) : t("itinerary.generate.addDays")}
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(Math.max(1, Math.min(60, Number(count) || 3)));
            }}
          >
            <p className="text-sm">{days.length ? t("itinerary.generate.noDatesBlank") : t("itinerary.generate.howMany")}</p>
            <Input type="number" min={1} max={60} value={count} onChange={(e) => setCount(e.target.value)} aria-label={t("itinerary.generate.numberOfDays")} autoFocus />
            <Button type="submit" size="sm" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} {t("itinerary.generate.create")}
            </Button>
          </form>
        )}
      </PopoverContent>
    </Popover>
  );
}
