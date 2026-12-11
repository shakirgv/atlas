"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { MoreHorizontal, Pencil, Plane, Plus, Trash2 } from "lucide-react";
import { addBag, deleteBag, updateBag } from "@/actions/packing";
import { itemState, kg, limitTone, totalGrams } from "@/lib/packing";
import type { PackingBag, PackingItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { usePacking } from "./store";

const NO_FLIGHT = "__none";

/** The allowance a bag is checked against: its own limit, else its flight's. */
export function bagLimit(bag: PackingBag, bookings: { id: string; allowanceKg: number | null }[]): number | null {
  if (bag.limit_kg != null) return Number(bag.limit_kg);
  return bag.booking_id ? (bookings.find((b) => b.id === bag.booking_id)?.allowanceKg ?? null) : null;
}

/** Weight, allowance and progress under a bag's name. Things worn don't count toward a limit. */
export function BagMeta({ bag, items }: { bag: PackingBag; items: PackingItem[] }) {
  const t = useTranslations();
  const { data } = usePacking();
  const { grams, estimated } = totalGrams(items);
  const wearing = bag.kind === "wearing";
  const limit = wearing ? null : bagLimit(bag, data.bookings);
  const tone = limitTone(grams, limit);
  const packed = items.filter((i) => itemState(i) === "packed").length;
  const flight = bag.booking_id ? data.bookings.find((b) => b.id === bag.booking_id) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className={cn("num font-medium", tone === "warn" && "text-[#b57a14] dark:text-planned", tone === "over" && "text-danger")}>
          {estimated ? "~" : ""}
          {kg(grams)}
          {limit ? ` / ${limit} kg` : " kg"}
          {wearing ? <span className="ml-1 font-normal text-muted">{tr("packing.bagTools.notCounted")}</span> : null}
        </span>
        {flight && !wearing ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            <Plane className="size-3" aria-hidden /> {flight.title}
          </span>
        ) : null}
      </div>
      {limit ? <Progress value={Math.min(100, (grams / (limit * 1000)) * 100)} color={tone === "over" ? "var(--danger)" : tone === "warn" ? "var(--planned)" : "var(--visited)"} /> : null}
      <span className="num text-xs text-muted">
        {t("packing.progress.packed", { packed, total: items.length })}
      </span>
    </div>
  );
}

function BagDialog({ bag, onClose }: { bag: PackingBag | null; onClose: () => void }) {
  const t = useTranslations();
  const { data, run } = usePacking();
  const [name, setName] = useState(bag?.name ?? "");
  const [flight, setFlight] = useState(bag?.booking_id ?? NO_FLIGHT);
  const [limit, setLimit] = useState(bag?.limit_kg != null ? String(bag.limit_kg) : "");
  const flights = data.bookings.filter((b) => b.type === "flight");
  const selected = flights.find((f) => f.id === flight);
  const limitNum = limit.trim() ? Number(limit.replace(",", ".")) : null;
  const bad = limitNum !== null && (!Number.isFinite(limitNum) || limitNum < 0 || limitNum > 200);
  const submit = () => {
    const n = name.trim();
    if (!n || bad) return;
    if (!bag) run(() => addBag(data.trip.id, n), tr("packing.added", { name: n }));
    else run(() => updateBag(bag.id, { name: n, booking_id: flight === NO_FLIGHT ? null : flight, limit_kg: limitNum }), tr("packing.toasts.bagSaved"));
    onClose();
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={bag ? t("packing.bags.edit", { name: bag.name }) : t("packing.bagTools.newBag")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button onClick={submit} disabled={!name.trim() || bad}>
            {bag ? t("common.save") : t("packing.bags.add")}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label={t("packing.categoryTools.name")} htmlFor="bag-name">
          <Input id="bag-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus placeholder={t("packing.bags.namePlaceholder")} />
        </Field>
        {bag && bag.kind !== "wearing" && (
          <>
            <Field label={t("packing.bags.flight")} htmlFor="bag-flight" hint={selected ? (selected.allowanceKg ? t("packing.bags.allowance", { kg: selected.allowanceKg }) : t("packing.bagTools.flightHasNoBaggageAllowance")) : undefined}>
              <Combobox
                id="bag-flight"
                value={flight}
                onChange={setFlight}
                options={[{ value: NO_FLIGHT, label: t("packing.bags.noFlight") }, ...flights.map((f) => ({ value: f.id, label: f.title }))]}
                placeholder={t("packing.bags.noFlight")}
                searchPlaceholder={t("packing.bags.findFlight")}
                emptyText={t("packing.bags.noFlights")}
              />
            </Field>
            <Field label={t("packing.bags.limit")} htmlFor="bag-limit" hint={t("packing.bags.limitHint")} error={bad ? t("packing.bagTools.between0200Kg") : undefined}>
              <Input id="bag-limit" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="23" />
            </Field>
          </>
        )}
      </form>
    </ResponsiveDialog>
  );
}

export function BagMenu({ bag }: { bag: PackingBag }) {
  const t = useTranslations();
  const { run } = usePacking();
  const confirm = useConfirm();
  const [edit, setEdit] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t("packing.item.moreFor", { name: bag.name })}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-52">
          <DropdownMenuItem onSelect={() => setEdit(true)}>
            <Pencil /> {bag.kind === "wearing" ? t("packing.categoryTools.rename") : t("packing.bagTools.renameFlightLimit")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            destructive
            onSelect={async () => {
              if (await confirm({ title: t("packing.categoryTools.deleteTitle", { name: bag.name }), description: t("packing.bagTools.itsItemsStayListNo"), confirmLabel: t("packing.bagTools.deleteBag") })) run(() => deleteBag(bag.id), tr("packing.toasts.bagDeleted"));
            }}
          >
            <Trash2 /> {t("packing.item.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {edit && <BagDialog bag={bag} onClose={() => setEdit(false)} />}
    </>
  );
}

export function AddBagButton() {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Plus /> {t("packing.bags.add")}
      </Button>
      {open && <BagDialog bag={null} onClose={() => setOpen(false)} />}
    </>
  );
}
