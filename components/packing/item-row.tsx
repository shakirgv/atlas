"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRightLeft, FileText, GripVertical, Link2, Minus, MoreHorizontal, Pencil, Plus, ShoppingCart, SlidersHorizontal, Trash2, Undo2 } from "lucide-react";
import { extrasOf, isBeforeYouGo, isCardItem, itemState, unitGrams } from "@/lib/packing";
import type { PackingItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { usePacking } from "./store";

const linkedHint = () => tr("packing.item.linkedHint");

/** Quantity stepper: − 5 +. */
export function Stepper({ value, onChange, label, big }: { value: number; onChange: (v: number) => void; label: string; big?: boolean }) {
  const t = useTranslations();
  const size = big ? "size-10" : "size-8";
  return (
    <div className="inline-flex items-center rounded-[10px] border border-border bg-surface" role="group" aria-label={label}>
      <button type="button" className={cn("grid place-items-center text-muted hover:text-ink disabled:opacity-40", size)} onClick={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} aria-label={t("packing.item.fewer")}>
        <Minus className="size-3.5" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={999}
        value={value}
        onChange={(e) => onChange(Math.min(999, Math.max(1, Math.round(Number(e.target.value) || 1))))}
        className="num w-10 bg-transparent text-center text-sm outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        aria-label={label}
      />
      <button type="button" className={cn("grid place-items-center text-muted hover:text-ink disabled:opacity-40", size)} onClick={() => onChange(Math.min(999, value + 1))} disabled={value >= 999} aria-label={t("packing.toolbar.more")}>
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

/** The warning under a card item when cards from home don't work at the destination. */
export function CardWarning({ item }: { item: PackingItem }) {
  const t = useTranslations();
  const { data } = usePacking();
  if (!isCardItem(item.label, item.category)) return null;
  const bad = data.destinations.filter((d) => d.cards === "no" || d.cards === "limited");
  if (!bad.length) return null;
  const names = bad.map((d) => d.name).join(", ");
  return (
    <Link href={bad[0]!.href} className="mt-1 flex items-start gap-1.5 rounded-lg bg-planned-soft px-2 py-1 text-xs text-ink hover:bg-planned/25">
      <AlertTriangle className="mt-px size-3.5 shrink-0 text-[#b57a14] dark:text-planned" aria-hidden />
      <span>
        {t("packing.item.cardWarning", { countries: names })} <span className="font-medium text-accent">{t("packing.templates.essentials")}</span>
      </span>
    </Link>
  );
}

export type RowHandle = { attributes: React.HTMLAttributes<HTMLElement>; listeners: Record<string, unknown> | undefined };

export function ItemRow({
  item,
  showBag,
  showWeight,
  onDetails,
  onMove,
  handle,
  big,
}: {
  item: PackingItem;
  showBag?: boolean;
  showWeight?: boolean;
  onDetails: (item: PackingItem) => void;
  onMove: (item: PackingItem) => void;
  handle?: RowHandle;
  /** Packing mode: 48px rows. */
  big?: boolean;
}) {
  const t = useTranslations();
  const { data, setState, patch, remove } = usePacking();
  const x = extrasOf(item);
  const state = itemState(item);
  const byg = isBeforeYouGo(item.category);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ name: x.name, quantity: x.quantity, note: x.note ?? "" });
  const [menu, setMenu] = useState(false);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
  const booking = x.bookingId ? data.bookings.find((b) => b.id === x.bookingId) : null;
  const doc = x.documentId ? data.documents.find((d) => d.id === x.documentId) : null;
  const linked = Boolean(booking || doc);
  const bag = showBag && x.bagId ? data.bags?.find((b) => b.id === x.bagId) : null;
  const weight = showWeight ? unitGrams({ label: x.name, weight_g: x.weightG }) : null;
  const cbId = `pk-${item.id}`;

  const startEdit = () => {
    setDraft({ name: x.name, quantity: x.quantity, note: x.note ?? "" });
    setEditing(true);
  };
  const save = () => {
    setEditing(false);
    const p: Parameters<typeof patch>[1] = {};
    const name = draft.name.trim();
    if (name && name !== x.name) p.label = name;
    if (draft.quantity !== x.quantity) p.quantity = draft.quantity;
    if ((draft.note.trim() || null) !== x.note) p.note = draft.note.trim() || null;
    if (Object.keys(p).length) patch(item.id, p);
  };

  // Long-press on a phone opens the menu ("To buy" and the rest).
  const touch = {
    onTouchStart: () => {
      press.current = setTimeout(() => setMenu(true), 500);
    },
    onTouchEnd: () => press.current && clearTimeout(press.current),
    onTouchMove: () => press.current && clearTimeout(press.current),
  };

  if (editing) {
    return (
      <div className="rounded-lg bg-surface-2 p-2">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setEditing(false);
            }
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label={t("packing.item.name")} autoFocus className="h-9 min-w-40 flex-1" maxLength={120} />
            {!byg && <Stepper value={draft.quantity} onChange={(q) => setDraft({ ...draft, quantity: q })} label={t("packing.item.quantity")} />}
          </div>
          <Input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder={t("packing.item.notePlaceholder")} aria-label={t("packing.item.note")} className="h-9" maxLength={300} disabled={!data.ready} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={!draft.name.trim()}>
              {t("common.save")}
            </Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className={cn("group flex items-start gap-2 rounded-lg px-1 hover:bg-ink/[0.03]", big ? "min-h-12 py-2.5" : "py-1.5")} {...touch}>
      {handle && (
        <button type="button" className="mt-0.5 grid size-6 shrink-0 cursor-grab touch-none place-items-center rounded text-muted/60 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 max-md:hidden" aria-label={t("packing.item.drag", { name: x.name })} {...handle.attributes} {...handle.listeners}>
          <GripVertical className="size-3.5" />
        </button>
      )}
      <Checkbox
        id={cbId}
        checked={state === "packed"}
        className={cn("mt-0.5", big && "size-6")}
        title={linked ? linkedHint() : undefined}
        aria-description={linked ? linkedHint() : undefined}
        onCheckedChange={(v) => setState([item.id], v ? "packed" : "ready")}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <label htmlFor={cbId} className="sr-only">
            {x.name}
          </label>
          <button type="button" onClick={startEdit} className={cn("text-start hover:underline hover:decoration-dotted", big ? "text-base" : "text-sm", state === "packed" && "text-muted line-through")} title={t("packing.item.clickToEdit")}>
            {x.name}
            {x.quantity > 1 && <span className="num ms-1 text-muted">×{x.quantity}</span>}
          </button>
          {state === "to_buy" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-planned-soft px-1.5 py-px text-[11px] font-medium">
              <ShoppingCart className="size-3" aria-hidden /> {t("packing.states.toBuy")}
            </span>
          )}
          {x.leaveBehind && <span className="rounded-full bg-surface-2 px-1.5 py-px text-[11px] text-muted">{t("packing.item.leaveBehind")}</span>}
          {bag && <span className="rounded-full bg-surface-2 px-1.5 py-px text-[11px] text-muted">{bag.name}</span>}
          {weight?.grams ? (
            <span className="num text-[11px] text-muted" title={weight.estimated ? t("packing.itemRow.estimatedWeight") : undefined}>
              {weight.estimated ? "~" : ""}
              {weight.grams * x.quantity >= 1000 ? t("packing.bags.weight", { kg: Math.round((weight.grams * x.quantity) / 100) / 10 }) : `${weight.grams * x.quantity} g`}
            </span>
          ) : null}
        </div>
        {x.note && <p className="text-xs text-muted">{x.note}</p>}
        {linked && (
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <Link href={booking ? "/bookings" : "/documents"} className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-1.5 py-px font-medium text-ink hover:bg-accent/20">
              {booking ? <Link2 className="size-3" aria-hidden /> : <FileText className="size-3" aria-hidden />}
              {booking?.title ?? doc?.title}
            </Link>
            <span>{linkedHint()}</span>
          </p>
        )}
        <CardWarning item={item} />
      </div>
      <DropdownMenu open={menu} onOpenChange={setMenu}>
        <DropdownMenuTrigger asChild>
          <button type="button" className={cn("grid shrink-0 place-items-center rounded text-muted opacity-0 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 max-md:opacity-100", big ? "size-10" : "size-7")} aria-label={t("packing.item.moreFor", { name: x.name })}>
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-52">
          <DropdownMenuItem onSelect={startEdit}>
            <Pencil /> {t("packing.item.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onDetails(item)}>
            <SlidersHorizontal /> {t("packing.item.details")}
          </DropdownMenuItem>
          {!byg &&
            (state === "to_buy" ? (
              <DropdownMenuItem onSelect={() => setState([item.id], "ready")}>
                <Undo2 /> {t("packing.item.markBought")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => setState([item.id], "to_buy")} disabled={!data.ready}>
                <ShoppingCart /> {t("packing.item.markToBuy")}
              </DropdownMenuItem>
            ))}
          <DropdownMenuItem onSelect={() => onMove(item)}>
            <ArrowRightLeft /> {t("packing.item.moveTo")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => remove([item.id])}>
            <Trash2 /> {t("packing.item.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
