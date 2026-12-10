"use client";
import {
  Baby,
  Backpack,
  Bike,
  Book,
  Briefcase,
  Camera,
  Dog,
  Droplets,
  Dumbbell,
  FileText,
  Gamepad2,
  Gift,
  Glasses,
  HeartPulse,
  ListChecks,
  Music,
  Package,
  Pill,
  Plug,
  Shirt,
  Snowflake,
  Sun,
  Tent,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { BEFORE_YOU_GO, type CategoryIcon, type PackingPrefs } from "@/lib/packing";

export const ICONS: Record<CategoryIcon, LucideIcon> = {
  package: Package,
  shirt: Shirt,
  plug: Plug,
  file: FileText,
  wallet: Wallet,
  heart: HeartPulse,
  backpack: Backpack,
  droplets: Droplets,
  camera: Camera,
  baby: Baby,
  dog: Dog,
  dumbbell: Dumbbell,
  tent: Tent,
  gift: Gift,
  briefcase: Briefcase,
  book: Book,
  music: Music,
  snowflake: Snowflake,
  sun: Sun,
  utensils: Utensils,
  bike: Bike,
  pill: Pill,
  glasses: Glasses,
  gamepad: Gamepad2,
};

const BUILTIN: Record<string, LucideIcon> = {
  [BEFORE_YOU_GO.toLowerCase()]: ListChecks,
  documents: FileText,
  money: Wallet,
  tech: Plug,
  clothes: Shirt,
  toiletries: Droplets,
  health: HeartPulse,
  gear: Backpack,
  general: Package,
};

export function categoryIcon(name: string, prefs?: Pick<PackingPrefs, "categories">): LucideIcon {
  const own = prefs?.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (own) return ICONS[own.icon];
  return BUILTIN[name.toLowerCase()] ?? Package;
}
