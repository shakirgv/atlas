"use client";
import { useState } from "react";
import { extrasOf, isBeforeYouGo, presetGrams, QUICK_WEIGHTS } from "@/lib/packing";
import type { PackingItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { Field, Input } from "@/components/ui/input";
import { FilterChip, Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { categoryIcon } from "./category-icon";
import { Stepper } from "./item-row";
import { usePacking } from "./store";

const NO_BAG = "__none";
const NO_LINK = "__none";

export function useCategoryOptions(categories: string[]): ComboOption[] {
  const { data } = usePacking();
  return categories.map((c) => {
    const Icon = categoryIcon(c, data.trip.prefs);
    return { value: c, label: c, prefix: <Icon className="size-4 text-muted" aria-hidden /> };
  });
}

function useBagOptions(): ComboOption[] {
  const { data } = usePacking();
  return [{ value: NO_BAG, label: "No bag" }, ...(data.bags ?? []).map((b) => ({ value: b.id, label: b.name }))];
}

/** Move one item to another category or bag. The keyboard way to do what dragging does. */
export function MoveDialog({ item, categories, onClose }: { item: PackingItem | null; categories: string[]; onClose: () => void }) {
  const { data, move } = usePacking();
  const catOptions = useCategoryOptions(categories);
  const bagOptions = useBagOptions();
  const [cat, setCat] = useState(item?.category ?? "");
  const [bag, setBag] = useState(item?.bag_id ?? NO_BAG);
  if (!item) return null;
  const x = extrasOf(item);
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Move “${x.name}”`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              const to: { category?: string; bagId?: string | null } = {};
              if (cat && cat !== item.category) to.category = cat;
              const b = bag === NO_BAG ? null : bag;
              if (data.bags && b !== (item.bag_id ?? null)) to.bagId = b;
              if (Object.keys(to).length) move([item.id], to);
              onClose();
            }}
          >
            Move
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Category" htmlFor="mv-cat">
          <Combobox id="mv-cat" value={cat} onChange={setCat} options={catOptions} placeholder="Choose a category" searchPlaceholder="Find a category" emptyText="No category found" />
        </Field>
        {data.bags && (
          <Field label="Bag" htmlFor="mv-bag">
            <Combobox id="mv-bag" value={bag} onChange={setBag} options={bagOptions} placeholder="Choose a bag" searchPlaceholder="Find a bag" emptyText="No bag found" />
          </Field>
        )}
      </div>
    </ResponsiveDialog>
  );
}

/** Everything about one item: name, quantity, note, category, bag, weight, linked ticket, "leave behind". */
export function DetailsDialog({ item, categories, onClose }: { item: PackingItem | null; categories: string[]; onClose: () => void }) {
  const { data, patch } = usePacking();
  const catOptions = useCategoryOptions(categories);
  const bagOptions = useBagOptions();
  const x = item ? extrasOf(item) : null;
  const [f, setF] = useState(() => ({
    name: x?.name ?? "",
    quantity: x?.quantity ?? 1,
    note: x?.note ?? "",
    category: item?.category ?? "",
    bag: x?.bagId ?? NO_BAG,
    weight: x?.weightG != null ? String(x.weightG) : "",
    link: x?.bookingId ? `b:${x.bookingId}` : x?.documentId ? `d:${x.documentId}` : NO_LINK,
    leaveBehind: x?.leaveBehind ?? false,
  }));
  if (!item || !x) return null;
  const byg = isBeforeYouGo(f.category);
  const preset = presetGrams(f.name);
  const linkOptions: ComboOption[] = [
    { value: NO_LINK, label: "Not linked" },
    ...data.bookings.map((b) => ({ value: `b:${b.id}`, label: `Booking · ${b.title}` })),
    ...data.documents.map((d) => ({ value: `d:${d.id}`, label: `Document · ${d.title}` })),
  ];
  const grams = f.weight.trim() === "" ? null : Math.round(Number(f.weight));
  const weightBad = grams !== null && (!Number.isFinite(grams) || grams < 0 || grams > 100_000);

  const save = () => {
    const p: Parameters<typeof patch>[1] = {};
    if (f.name.trim() && f.name.trim() !== x.name) p.label = f.name.trim();
    if (f.quantity !== x.quantity) p.quantity = f.quantity;
    if ((f.note.trim() || null) !== x.note) p.note = f.note.trim() || null;
    if (f.category && f.category !== item.category) p.category = f.category;
    const bag = f.bag === NO_BAG ? null : f.bag;
    if (data.bags && bag !== x.bagId) p.bag_id = bag;
    if (!weightBad && grams !== x.weightG) p.weight_g = grams;
    const bookingId = f.link.startsWith("b:") ? f.link.slice(2) : null;
    const documentId = f.link.startsWith("d:") ? f.link.slice(2) : null;
    if (bookingId !== x.bookingId) p.booking_id = bookingId;
    if (documentId !== x.documentId) p.document_id = documentId;
    if (f.leaveBehind !== x.leaveBehind) p.leave_behind = f.leaveBehind;
    if (Object.keys(p).length) patch(item.id, p);
    onClose();
  };

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Item details"
      description={data.ready ? undefined : "Only the name and category can be saved until supabase/migrations/023_packing.sql is run."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!f.name.trim() || weightBad}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Name" htmlFor="it-name" className="min-w-48 flex-1">
            <Input id="it-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} />
          </Field>
          {!byg && (
            <Field label="Quantity">
              <Stepper value={f.quantity} onChange={(q) => setF({ ...f, quantity: q })} label="Quantity" big />
            </Field>
          )}
        </div>
        <Field label="Note" htmlFor="it-note">
          <Input id="it-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Shown under the name, e.g. the blue one" maxLength={300} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="it-cat">
            <Combobox id="it-cat" value={f.category} onChange={(v) => setF({ ...f, category: v })} options={catOptions} placeholder="Choose a category" searchPlaceholder="Find a category" emptyText="No category found" />
          </Field>
          {data.bags && !byg && (
            <Field label="Bag" htmlFor="it-bag">
              <Combobox id="it-bag" value={f.bag} onChange={(v) => setF({ ...f, bag: v })} options={bagOptions} placeholder="Choose a bag" searchPlaceholder="Find a bag" emptyText="No bag found" />
            </Field>
          )}
        </div>
        {!byg && (
          <Field label="Weight of one, in grams" htmlFor="it-weight" error={weightBad ? "Between 0 and 100,000 g" : undefined}>
            <div className="flex flex-col gap-2">
              <Input id="it-weight" inputMode="numeric" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value.replace(/[^\d]/g, "") })} placeholder={preset ? `About ${preset} g` : "Optional"} />
              <div className="flex flex-wrap gap-1.5">
                {QUICK_WEIGHTS.map((w) => (
                  <FilterChip key={w.label} active={f.weight === String(w.grams)} onClick={() => setF({ ...f, weight: String(w.grams) })}>
                    {w.label} {w.grams} g
                  </FilterChip>
                ))}
              </div>
            </div>
          </Field>
        )}
        <Field label="Linked booking or document" htmlFor="it-link">
          <Combobox id="it-link" value={f.link} onChange={(v) => setF({ ...f, link: v })} options={linkOptions} placeholder="Not linked" searchPlaceholder="Find a booking or document" emptyText="Nothing found" />
        </Field>
        {!byg && (
          <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
            <span>
              Leave behind
              <span className="block text-xs text-muted">Used up or given away: left out of return packing.</span>
            </span>
            <Switch checked={f.leaveBehind} onCheckedChange={(v) => setF({ ...f, leaveBehind: v })} aria-label="Leave behind" />
          </label>
        )}
      </form>
    </ResponsiveDialog>
  );
}
