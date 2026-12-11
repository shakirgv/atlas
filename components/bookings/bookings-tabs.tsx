import { useTranslations } from "next-intl";
import Link from "next/link";
import { Plane, Ticket } from "lucide-react";
import { cn } from "@/lib/utils";

/** Bookings | Flights: links, so each tab loads only its own data. */
export function BookingsTabs({ active }: { active: "bookings" | "flights" }) {
  const t = useTranslations();
  const tab = (key: "bookings" | "flights", href: string, label: string, Icon: typeof Ticket) => (
    <Link
      href={href}
      aria-current={active === key ? "page" : undefined}
      className={cn(
        "relative -mb-px inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors [&_svg]:size-4",
        active === key ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink",
      )}
    >
      <Icon aria-hidden /> {label}
    </Link>
  );
  return (
    <nav aria-label={t("bookings.tabs.label")} className="-mx-1 flex items-center gap-1 border-b border-border px-1">
      {tab("bookings", "/bookings", t("bookings.tabs.all"), Ticket)}
      {tab("flights", "/bookings?tab=flights", t("bookings.tabs.flights"), Plane)}
    </nav>
  );
}
