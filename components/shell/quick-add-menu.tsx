"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { Building2, Camera, FileText, Flag, MapPin, PartyPopper, Plus, UtensilsCrossed, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useWorkspace, type QuickAddKind } from "./workspace";

export const QUICK_ADD_ITEMS: { kind: QuickAddKind; label: string; icon: typeof Plus; hint: string }[] = [
  { kind: "country", get label() { return tr("common.country"); }, icon: Flag, get hint() { return tr("shell.quickAdd.countryHint"); } },
  { kind: "city", get label() { return tr("common.city"); }, icon: Building2, get hint() { return tr("shell.quickAdd.cityHint"); } },
  { kind: "place", get label() { return tr("common.place"); }, icon: MapPin, get hint() { return tr("shell.quickAdd.placeHint"); } },
  { kind: "expense", get label() { return tr("shell.quickAdd.expense"); }, icon: Wallet, get hint() { return tr("shell.quickAdd.expenseHint"); } },
  { kind: "memory", get label() { return tr("shell.quickAdd.memory"); }, icon: Camera, get hint() { return tr("shell.quickAdd.memoryHint"); } },
  { kind: "document", get label() { return tr("shell.quickAdd.document"); }, icon: FileText, get hint() { return tr("shell.quickAdd.documentHint"); } },
  { kind: "event", get label() { return tr("shell.quickAdd.event"); }, icon: PartyPopper, get hint() { return tr("shell.quickAdd.eventHint"); } },
  { kind: "dish", get label() { return tr("shell.quickAdd.dish"); }, icon: UtensilsCrossed, get hint() { return tr("shell.quickAdd.dishHint"); } },
];

export function QuickAddMenu() {
  const tx = useTranslations();
  const ws = useWorkspace();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" className="h-9">
          <Plus /> <span className="max-lg:sr-only">{tx("shell.quickAdd.title")}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuLabel>{tx("shell.quickAdd.addTo", { name: ws.isAll ? tx("shell.quickAdd.yourTrips") : (ws.trips.find((t) => t.id === ws.activeTripId)?.title ?? tx("common.trip")) })}</DropdownMenuLabel>
        {QUICK_ADD_ITEMS.map((i) => (
          <DropdownMenuItem key={i.kind} onSelect={() => ws.openQuickAdd(i.kind)}>
            <i.icon />
            <span className="flex flex-col">
              <span>{i.label}</span>
              <span className="text-xs text-muted">{i.hint}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
