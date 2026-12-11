import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { PartyPopper } from "lucide-react";
import { HOLIDAY_TIP } from "@/lib/events/model";

/** What an itinerary day shows about events: the public holidays on it and how many other events (not dismissed). */
export type DayEvents = { holidays: string[]; count: number };

/** "Public holiday · X" in a day header. It sits inside the header's toggle button, so the tip is a native title. */
export function HolidayChip({ names }: { names: string[] }) {
  if (!names.length) return null;
  return (
    <span title={HOLIDAY_TIP} className="inline-flex items-center rounded-full bg-planned-soft px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-ink">
      {tr("events.publicHoliday", { name: names.join(", ") })}
    </span>
  );
}

/** "Events today (N)": opens the trip's Events tab on that date. */
export function EventsTodayLink({ tripId, date, count }: { tripId: string; date: string; count: number }) {
  const t = useTranslations();
  if (!count) return null;
  return (
    <Link href={`/trips/${tripId}?tab=events&date=${date}`} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-dream-soft px-2.5 py-1 text-xs font-medium text-ink hover:bg-dream-soft/70">
      <PartyPopper className="size-3.5" /> {t("events.eventsToday", { count })}
    </Link>
  );
}
