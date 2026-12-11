"use client";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, CheckCheck, ChevronDown, type LucideIcon } from "lucide-react";
import { reorderItems } from "@/actions/packing";
import { itemState } from "@/lib/packing";
import type { PackingItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ItemRow } from "./item-row";
import { usePacking } from "./store";

export type ListGroup = {
  /** A category name, or a bag id (or "none" for items in no bag). */
  id: string;
  title: string;
  icon: LucideIcon;
  items: PackingItem[];
  /** Under the title: weight, allowance, progress. */
  meta?: React.ReactNode;
  /** The ⋯ menu of the section. */
  menu?: React.ReactNode;
  /** What dropping an item here changes. */
  target: { category: string } | { bagId: string | null };
  /** "Before you go": ticks mean done, not packed. */
  tasks?: boolean;
};

function SortableItem(props: { item: PackingItem; showBag: boolean; showWeight: boolean; onDetails: (i: PackingItem) => void; onMove: (i: PackingItem) => void; big?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.item.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(isDragging && "relative z-10 rounded-lg bg-surface opacity-80 shadow-lg")}>
      <ItemRow {...props} handle={{ attributes, listeners }} />
    </li>
  );
}

function Section({
  group,
  collapsed,
  onToggle,
  showBag,
  showWeight,
  onDetails,
  onMove,
  big,
}: {
  group: ListGroup;
  collapsed: boolean;
  onToggle: () => void;
  showBag: boolean;
  showWeight: boolean;
  onDetails: (i: PackingItem) => void;
  onMove: (i: PackingItem) => void;
  big?: boolean;
}) {
  const t = useTranslations();
  const { setState } = usePacking();
  const { setNodeRef, isOver } = useDroppable({ id: `group:${group.id}` });
  const packed = group.items.filter((i) => itemState(i) === "packed").length;
  const all = group.items.length;
  const done = all > 0 && packed === all;
  const Icon = group.icon;
  const bodyId = `pk-sec-${group.id}`;
  return (
    <section ref={setNodeRef} className={cn("card p-4 transition-shadow", isOver && "ring-2 ring-accent/50", group.tasks && "border-dashed")} aria-label={group.title}>
      <div className={cn("flex items-center gap-2", !collapsed && "mb-2")}>
        <button type="button" onClick={onToggle} aria-expanded={!collapsed} aria-controls={bodyId} className="flex min-w-0 flex-1 items-center gap-2 text-start">
          <Icon className={cn("size-4 shrink-0", group.tasks ? "text-accent" : "text-muted")} aria-hidden />
          <h2 className="truncate text-lg font-semibold">{group.title}</h2>
          <span className={cn("num shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", done ? "bg-visited-soft text-ink" : "text-muted")}>
            {done ? <Check className="inline size-3" aria-hidden /> : null} {packed}/{all}
          </span>
          <ChevronDown className={cn("ms-auto size-4 shrink-0 text-muted transition-transform", collapsed && "-rotate-90")} aria-hidden />
        </button>
        {all > 0 && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={done ? t("packing.list.untickAll", { group: group.title }) : t("packing.list.tickAll", { group: group.title })}
            title={done ? t("packing.packingList.untickAll") : group.tasks ? t("packing.packingList.markAllDone") : t("packing.packingList.checkAll")}
            onClick={() => setState(group.items.filter((i) => (done ? true : itemState(i) !== "packed")).map((i) => i.id), done ? "ready" : "packed")}
          >
            <CheckCheck />
          </Button>
        )}
        {group.menu}
      </div>
      {group.meta && !collapsed ? <div className="mb-2">{group.meta}</div> : null}
      {!collapsed && (
        <SortableContext id={group.id} items={group.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ul id={bodyId} className="flex min-h-6 flex-col">
            {group.items.map((i) => (
              <SortableItem key={i.id} item={i} showBag={showBag} showWeight={showWeight} onDetails={onDetails} onMove={onMove} big={big} />
            ))}
            {!group.items.length && <li className="px-1 py-1.5 text-xs text-muted">{t("packing.list.emptyGroup")}</li>}
          </ul>
        </SortableContext>
      )}
    </section>
  );
}

/** Sections of items. Items can be dragged within a section to reorder, or into another one to move. */
export function PackingList({
  groups,
  collapsed,
  onToggle,
  showBag,
  showWeight,
  onDetails,
  onMove,
  big,
  columns = true,
}: {
  groups: ListGroup[];
  collapsed: Set<string>;
  onToggle: (id: string) => void;
  showBag: boolean;
  showWeight: boolean;
  onDetails: (i: PackingItem) => void;
  onMove: (i: PackingItem) => void;
  big?: boolean;
  columns?: boolean;
}) {
  const { data, move, run } = usePacking();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  // The order after a drag, until the server's list comes back.
  const [order, setOrder] = useState<{ base: PackingItem[]; ids: Record<string, string[]> }>({ base: data.items, ids: {} });
  if (order.base !== data.items) setOrder({ base: data.items, ids: {} });

  const shown = useMemo(
    () =>
      groups.map((g) => {
        const ids = order.ids[g.id];
        if (!ids) return g;
        const rank = new Map(ids.map((id, i) => [id, i]));
        return { ...g, items: [...g.items].sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6)) };
      }),
    [groups, order.ids],
  );

  const groupOf = (id: string) => (id.startsWith("group:") ? shown.find((g) => `group:${g.id}` === id) : shown.find((g) => g.items.some((i) => i.id === id)));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    const from = groupOf(String(active.id));
    const to = groupOf(String(over.id));
    if (!from || !to) return;
    const id = String(active.id);
    if (from.id !== to.id) {
      move([id], "category" in to.target ? { category: to.target.category } : { bagId: to.target.bagId });
      return;
    }
    const ids = from.items.map((i) => i.id);
    const a = ids.indexOf(id);
    const b = ids.indexOf(String(over.id));
    if (a < 0 || b < 0 || a === b) return;
    const next = arrayMove(ids, a, b);
    setOrder((o) => ({ ...o, ids: { ...o.ids, [from.id]: next } }));
    run(() => reorderItems(data.trip.id, next));
  };

  return (
    <DndContext id="packing-dnd" sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
      <div className={cn(columns ? "columns-1 gap-4 md:columns-2 xl:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid" : "flex flex-col gap-3")}>
        {shown.map((g) => (
          <Section key={g.id} group={g} collapsed={collapsed.has(g.id)} onToggle={() => onToggle(g.id)} showBag={showBag} showWeight={showWeight} onDetails={onDetails} onMove={onMove} big={big} />
        ))}
      </div>
    </DndContext>
  );
}
