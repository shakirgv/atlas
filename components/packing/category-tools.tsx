"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { createElement, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, GripVertical, ListOrdered, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { createCategory, deleteCategory, renameCategory, reorderCategories } from "@/actions/packing";
import { BUILTIN_CATEGORIES, CATEGORY_ICONS, GENERAL, isBeforeYouGo, type CategoryIcon } from "@/lib/packing";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { categoryIcon, ICONS } from "./category-icon";
import { usePacking } from "./store";

function IconPicker({ value, onChange }: { value: CategoryIcon; onChange: (v: CategoryIcon) => void }) {
  const t = useTranslations();
  return (
    <div role="radiogroup" aria-label={t("packing.categoryTools.icon")} className="grid grid-cols-8 gap-1.5">
      {CATEGORY_ICONS.map((name) => {
        const Icon = ICONS[name];
        return (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={value === name}
            aria-label={name}
            onClick={() => onChange(name)}
            className={cn("grid aspect-square place-items-center rounded-[10px] border transition-colors", value === name ? "border-ink bg-ink text-bg" : "border-border bg-surface text-muted hover:text-ink")}
          >
            <Icon className="size-4" />
          </button>
        );
      })}
    </div>
  );
}

/** "+ New category" and renaming one: a name and an icon. */
export function CategoryDialog({ mode, from, onClose }: { mode: "new" | "rename"; from?: string; onClose: () => void }) {
  const t = useTranslations();
  const { data, run } = usePacking();
  const own = from ? data.trip.prefs.categories.find((c) => c.name === from) : undefined;
  const [name, setName] = useState(from ?? "");
  const [icon, setIcon] = useState<CategoryIcon>(own?.icon ?? "package");
  const submit = () => {
    const n = name.trim();
    if (!n) return;
    if (mode === "new") run(() => createCategory(data.trip.id, n, icon), tr("packing.added", { name: n }));
    else if (from) run(() => renameCategory(data.trip.id, from, n, icon), tr("packing.toasts.categoryRenamed"));
    onClose();
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={mode === "new" ? t("packing.toolbar.newCategory") : t("packing.categoryTools.renameNamed", { name: from ?? "" })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button onClick={submit} disabled={!name.trim()}>
            {mode === "new" ? t("packing.categoryTools.addCategory") : t("common.save")}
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
        <Field label={t("packing.categoryTools.name")} htmlFor="cat-name">
          <Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus placeholder={t("packing.categoryTools.namePlaceholder")} />
        </Field>
        <Field label={t("packing.categoryTools.icon")}>
          <IconPicker value={icon} onChange={setIcon} />
        </Field>
      </form>
    </ResponsiveDialog>
  );
}

function SortableName({ name, index, count, onMove }: { name: string; index: number; count: number; onMove: (from: number, to: number) => void }) {
  const t = useTranslations();
  const { data } = usePacking();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: name });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("flex items-center gap-2 rounded-xl bg-surface-2 px-2 py-1.5", isDragging && "relative z-10 shadow-lg")}>
      <button type="button" className="grid size-8 cursor-grab touch-none place-items-center rounded text-muted hover:text-ink" aria-label={t("packing.item.drag", { name })} {...attributes} {...listeners}>
        <GripVertical className="size-4" />
      </button>
      {createElement(categoryIcon(name, data.trip.prefs), { className: "size-4 text-muted", "aria-hidden": true })}
      <span className="flex-1 text-sm">{name}</span>
      <Button variant="ghost" size="icon-sm" aria-label={t("packing.categoryTools.moveUp", { name })} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
        <ArrowUp />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label={t("packing.categoryTools.moveDown", { name })} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
        <ArrowDown />
      </Button>
    </li>
  );
}

/** Drag categories into the order the list shows them. Arrow buttons do the same from the keyboard. */
export function ReorderDialog({ categories, onClose }: { categories: string[]; onClose: () => void }) {
  const t = useTranslations();
  const { data, run } = usePacking();
  const [list, setList] = useState(categories);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const moveTo = (from: number, to: number) => setList((l) => arrayMove(l, from, to));
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("packing.categoryTools.reorder")}
      description={t("packing.categoryTools.reorderHint")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => {
              run(() => reorderCategories(data.trip.id, list), tr("packing.toasts.orderSaved"));
              onClose();
            }}
          >
            {t("packing.categoryTools.saveOrder")}
          </Button>
        </>
      }
    >
      <DndContext
        id="packing-categories-dnd"
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (!over || active.id === over.id) return;
          moveTo(list.indexOf(String(active.id)), list.indexOf(String(over.id)));
        }}
      >
        <SortableContext items={list} strategy={verticalListSortingStrategy}>
          <ul className="flex flex-col gap-1.5">
            {list.map((c, i) => (
              <SortableName key={c} name={c} index={i} count={list.length} onMove={moveTo} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </ResponsiveDialog>
  );
}

/** The ⋯ of a category: rename, reorder, delete (its items move to General). */
export function CategoryMenu({ name, onRename, onReorder }: { name: string; onRename: () => void; onReorder: () => void }) {
  const t = useTranslations();
  const { data, run } = usePacking();
  const confirm = useConfirm();
  const fixed = isBeforeYouGo(name);
  const builtin = (BUILTIN_CATEGORIES as readonly string[]).some((c) => c.toLowerCase() === name.toLowerCase());
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t("packing.item.moreFor", { name })}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-52">
        {!fixed && (
          <DropdownMenuItem onSelect={onRename}>
            <Pencil /> {t("packing.categoryTools.rename")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onReorder}>
          <ListOrdered /> {t("packing.categoryTools.reorder")}
        </DropdownMenuItem>
        {name !== GENERAL && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              destructive
              onSelect={async () => {
                if (await confirm({ title: t("packing.categoryTools.deleteTitle", { name }), description: builtin ? t("packing.categoryTools.itsItemsMoveGeneralCategory") : t("packing.categoryTools.deleteDescription"), confirmLabel: t("packing.categoryTools.deleteCategory") }))
                  run(() => deleteCategory(data.trip.id, name), tr("packing.toasts.categoryDeleted"));
              }}
            >
              <Trash2 /> {t("packing.item.delete")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
