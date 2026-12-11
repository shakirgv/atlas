"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { CalendarClock, MapPin } from "lucide-react";
import { fmtDate, todayIso } from "@/lib/dates";
import { BOOKING_TYPE_META } from "@/lib/icons";
import { itemIconMeta } from "@/lib/item-icons";
import type { TimelineEntry } from "@/lib/timeline";
import type { BookingType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Panel } from "./panel";

export type UpDay = { date: string; href: string; flags: string; title: string; entries: TimelineEntry[] };

const MAX_PER_DAY = 5;

const BADGE_CLASS = { confirmed: "bg-visited-soft text-visited", booked: "bg-visited-soft text-visited", pending: "bg-planned-soft text-ink" };

function Entry({ e }: { e: TimelineEntry }) {
  const meta = e.bookingId ? BOOKING_TYPE_META[e.type as BookingType] : itemIconMeta(e);
  const Icon = meta?.icon ?? MapPin;
  return (
    <li className={cn("flex min-w-0 items-start gap-1.5 text-xs text-muted", e.done && "line-through opacity-70")}>
      <Icon className={cn("mt-0.5 size-3 shrink-0", e.bookingId && "text-accent")} />
      {e.time && <span className="num shrink-0">{e.time}</span>}
      <span className="min-w-0 break-words">{e.title}</span>
      {e.badge && <span className={cn("shrink-0 rounded-full px-1.5 text-[10px] font-semibold uppercase leading-4", BADGE_CLASS[e.badge])}>{e.badge}</span>}
    </li>
  );
}

export function UpNext({ days }: { days: UpDay[] }) {
  const t = useTranslations();
  return (
    <Panel title={t("dashboard.upNext.title")} icon={CalendarClock} action={<Link href="/itinerary" className="text-sm font-medium text-accent">{t("common.itinerary")}</Link>} className="h-full">
      {days.length ? (
        <ol className="relative flex flex-col gap-4 before:absolute before:bottom-2 before:left-[19px] before:top-2 before:w-px before:bg-border">
          {days.map((d) => (
            <li key={d.date} className="relative flex gap-3">
              <Link href={d.href} className="relative z-10 flex size-10 shrink-0 flex-col items-center justify-center rounded-xl bg-surface ring-1 ring-border hover:ring-accent">
                <span className="text-[10px] uppercase leading-none text-muted">{fmtDate(d.date, "MMM")}</span>
                <span className="num font-display text-base font-semibold leading-tight">{fmtDate(d.date, "dd")}</span>
              </Link>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {d.flags} {d.title}
                  {d.date === todayIso() && <span className="ms-2 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">{t("common.today")}</span>}
                </p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {d.entries.slice(0, MAX_PER_DAY).map((e) => (
                    <Entry key={e.key} e={e} />
                  ))}
                  {d.entries.length > MAX_PER_DAY && <li className="text-xs text-muted">{t("common.moreCount", { count: d.entries.length - MAX_PER_DAY })}</li>}
                  {!d.entries.length && <li className="text-xs text-muted">{t("dashboard.upNext.nothing")}</li>}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">
          {t.rich("dashboard.upNext.noDays", {
            link: (c) => (
              <Link href="/itinerary" className="font-medium text-accent">
                {c}
              </Link>
            ),
          })}
        </p>
      )}
    </Panel>
  );
}
