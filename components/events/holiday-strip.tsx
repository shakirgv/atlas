import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { countryName } from "@/lib/countries";
import { fmtDate } from "@/lib/dates";
import { HOLIDAY_TIP, type EventView } from "@/lib/events/model";
import { SectionTitle } from "@/components/common/page-header";

/** "Public holidays" on a trip's overview: the holidays during the trip, each with its date and country. */
export function HolidayStrip({ tripId, holidays, unsupported }: { tripId: string; holidays: EventView[]; unsupported: string[] }) {
  const t = useTranslations();
  const shown = holidays.filter((h) => h.category === "holiday" && h.status !== "dismissed");
  if (!shown.length && !unsupported.length) return null;
  return (
    <section aria-labelledby="holidays-title">
      <SectionTitle
        action={
          <Link href={`/trips/${tripId}?tab=events`} className="text-sm font-medium text-accent hover:underline">
            {t("events.allEvents")}
          </Link>
        }
      >
        <span id="holidays-title">{t("events.holidaysTitle", { count: shown.length })}</span>
      </SectionTitle>
      {shown.length ? (
        <>
          <ul className="flex flex-col gap-1.5">
            {shown.map((h) => (
              <li key={h.id} className="flex items-baseline gap-3 rounded-[12px] border border-border bg-surface px-3 py-2 text-sm">
                <span className="w-28 shrink-0 font-medium">{fmtDate(h.startDate, "EEE d MMM")}</span>
                <span className="min-w-0 flex-1">{h.title}</span>
                <span className="shrink-0 text-[12px] text-muted">{countryName(h.countryCode)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] text-muted">{HOLIDAY_TIP}.</p>
        </>
      ) : null}
      {unsupported.map((cc) => (
        <p key={cc} className="mt-2 text-[13px] text-muted">
          {tr("events.holidayUnsupported", { country: countryName(cc) })}
        </p>
      ))}
    </section>
  );
}
