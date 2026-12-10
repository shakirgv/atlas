"use client";
import Link, { useLinkStatus } from "next/link";
import { useEffect, useRef } from "react";
import { Camera, FileText, LayoutDashboard, ListChecks, Loader2, Luggage, PartyPopper, Ticket, Wallet } from "lucide-react";
import { TRIP_TABS, type TripTab } from "@/lib/trip-tabs";
import { cn } from "@/lib/utils";

const META: Record<TripTab, { label: string; icon: typeof Wallet }> = {
  overview: { label: "Overview", icon: LayoutDashboard },
  itinerary: { label: "Itinerary", icon: ListChecks },
  bookings: { label: "Bookings", icon: Ticket },
  events: { label: "Events", icon: PartyPopper },
  budget: { label: "Budget", icon: Wallet },
  packing: { label: "Packing", icon: Luggage },
  documents: { label: "Documents", icon: FileText },
  memories: { label: "Memories", icon: Camera },
};

function Icon({ tab }: { tab: TripTab }) {
  const { pending } = useLinkStatus();
  const Shown = pending ? Loader2 : META[tab].icon;
  return <Shown className={cn("size-4", pending && "animate-spin")} />;
}

/** The trip's sections. Each is a link, so the address and the back button follow. */
export function TripTabs({ tripId, active }: { tripId: string; active: TripTab }) {
  const current = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // Only the strip moves: scrollIntoView would also move the page.
    const link = current.current;
    const strip = link?.parentElement;
    if (link && strip) strip.scrollLeft = link.offsetLeft - strip.offsetLeft - 8;
  }, [active]);
  return (
    <nav aria-label="Trip sections" className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto border-b border-border px-1">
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
