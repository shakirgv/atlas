import { tr } from "@/lib/i18n";
import {
  BarChart3,
  Building2,
  CalendarDays,
  Camera,
  Earth,
  FileText,
  Flag,
  Languages,
  Lightbulb,
  PartyPopper,
  LayoutDashboard,
  Luggage,
  type LucideIcon,
  MapPin,
  Plane,
  Settings,
  Siren,
  Sparkles,
  Ticket,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; /** A red icon, for SOS. */ tone?: "danger" };

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    get label() { return tr("common.overview"); },
    items: [
      { href: "/", get label() { return tr("nav.dashboard"); }, icon: LayoutDashboard },
      { href: "/map", get label() { return tr("nav.worldMap"); }, icon: Earth },
      { href: "/stats", get label() { return tr("nav.travelStats"); }, icon: BarChart3 },
      { href: "/assistant", get label() { return tr("nav.assistant"); }, icon: Sparkles },
    ],
  },
  {
    get label() { return tr("nav.groupPlan"); },
    items: [
      { href: "/trips", get label() { return tr("trips.pageTitle"); }, icon: Plane },
      { href: "/countries", get label() { return tr("common.countries"); }, icon: Flag },
      { href: "/cities", get label() { return tr("common.cities"); }, icon: Building2 },
      { href: "/places", get label() { return tr("common.places"); }, icon: MapPin },
      { href: "/inspiration", get label() { return tr("nav.inspiration"); }, icon: Lightbulb },
      { href: "/events", get label() { return tr("nav.events"); }, icon: PartyPopper },
      { href: "/itinerary", get label() { return tr("common.itinerary"); }, icon: CalendarDays },
      { href: "/bookings", get label() { return tr("common.bookings"); }, icon: Ticket },
      { href: "/packing", get label() { return tr("common.packing"); }, icon: Luggage },
      { href: "/language", get label() { return tr("nav.language"); }, icon: Languages },
    ],
  },
  {
    get label() { return tr("nav.groupTrack"); },
    items: [
      { href: "/budget", get label() { return tr("common.budget"); }, icon: Wallet },
      { href: "/memories", get label() { return tr("common.memories"); }, icon: Camera },
      { href: "/food", get label() { return tr("enums.placeCategory.food"); }, icon: UtensilsCrossed },
      { href: "/documents", get label() { return tr("common.documents"); }, icon: FileText },
      { href: "/sos", get label() { return tr("nav.sos"); }, icon: Siren, tone: "danger" },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = { href: "/settings", get label() { return tr("common.settings"); }, icon: Settings };

export const MOBILE_TABS: NavItem[] = [
  { href: "/", get label() { return tr("nav.dashboard"); }, icon: LayoutDashboard },
  { href: "/map", get label() { return tr("common.viewMap"); }, icon: Earth },
  { href: "/trips", get label() { return tr("trips.pageTitle"); }, icon: Plane },
  { href: "/budget", get label() { return tr("common.budget"); }, icon: Wallet },
];

const ALL_ITEMS = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];

export function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function titleForPath(pathname: string) {
  const match = [...ALL_ITEMS].sort((a, b) => b.href.length - a.href.length).find((i) => isActive(pathname, i.href));
  return match?.label ?? "Atlas";
}
