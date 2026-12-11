"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link, { useLinkStatus } from "next/link";
import { useEffect, useRef } from "react";
import { Camera, FileText, LayoutDashboard, ListChecks, Loader2, Luggage, PartyPopper, Ticket, Wallet } from "lucide-react";
import { TRIP_TABS, type TripTab } from "@/lib/trip-tabs";
import { cn } from "@/lib/utils";

const META: Record<TripTab, { label: string; icon: typeof Wallet }> = {
  overview: { get label() { return tr("common.overview"); }, icon: LayoutDashboard },
  itinerary: { get label() { return tr("common.itinerary"); }, icon: ListChecks },
  bookings: { get label() { return tr("common.bookings"); }, icon: Ticket },
  events: { get label() { return tr("trips.tabs.events"); }, icon: PartyPopper },
  budget: { get label() { return tr("common.budget"); }, icon: Wallet },
  packing: { get label() { return tr("common.packing"); }, icon: Luggage },
  documents: { get label() { return tr("common.documents"); }, icon: FileText },
  memories: { get label() { return tr("common.memories"); }, icon: Camera },
};

function Icon({ tab }: { tab: TripTab }) {
  const { pending } = useLinkStatus();
  const Shown = pending ? Loader2 : META[tab].icon;
  return <Shown className={cn("size-4", pending && "animate-spin")} />;
}

/** The trip's sections. Each is a link, so the address and the back button follow. */
export function TripTabs({ tripId, active }: { tripId: string; active: TripTab }) {
  const t = useTranslations();
  const current = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // Only the strip moves: scrollIntoView would also move the page.
    const link = current.current;
    const strip = link?.parentElement;
    if (link && strip) strip.scrollLeft = link.offsetLeft - strip.offsetLeft - 8;
  }, [active]);
  return (
    <nav aria-label={t("trips.tabs.label")} className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto border-b border-border px-1">
      {TRIP_TABS.map((tab) => (
        <Link
          key={tab}
          ref={tab === active ? current : undefined}
          href={tab === "overview" ? `/trips/${tripId}` : `/trips/${tripId}?tab=${tab}`}
          aria-current={tab === active ? "page" : undefined}
          scroll={false}
          className={cn("-mb-px inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors", tab === active ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink")}
        >
          <Icon tab={tab} />
          {META[tab].label}
        </Link>
      ))}
    </nav>
  );
}
