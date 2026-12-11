"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { BookmarkPlus, Copy, CopyPlus, Layers, Plus, Settings2, Sparkles, Trash2, X } from "lucide-react";
import { copyPackingFrom, createTemplate, deleteTemplate, duplicateTemplate, saveAsTemplate, updateTemplate } from "@/actions/packing";
import { BUILTIN_CATEGORIES } from "@/lib/packing";
import { BUILTIN_TEMPLATES, hasConditions, templateMatches, TRIP_TYPE_LABEL, TRIP_TYPES, type Template, type TemplateConditions, type TemplateItem, type TripType } from "@/lib/packing-templates";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, Input } from "@/components/ui/input";
import { FilterChip } from "@/components/ui/misc";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Stepper } from "./item-row";
import { usePacking } from "./store";
import { useTripClimate } from "./suggestions-panel";

/** Templates whose conditions this trip meets: built-in and my own. */
function useRecommended() {
  const { data } = usePacking();
  const w = useTripClimate();
  return useMemo(() => {
    const facts = { minTemp: w.coldest?.temp ?? null, maxTemp: w.warmest?.temp ?? null, days: data.trip.days, countries: data.destinations.map((d) => d.code), tripTypes: data.trip.tripTypes };
    return [...data.templates, ...BUILTIN_TEMPLATES].filter((t) => templateMatches(t.conditions, facts));
  }, [data, w.coldest, w.warmest]);
}

export function TemplatesMenu({ compact }: { compact?: boolean }) {
  const tx = useTranslations();
  const { data, add, run } = usePacking();
  const [manage, setManage] = useState(false);
  const recommended = useRecommended();
  const others = useMemo(() => {
    const seen = new Set<string>([data.trip.id]);
    return data.trips.filter((t) => !seen.has(t.id) && seen.add(t.id));
  }, [data.trips, data.trip.id]);
  const apply = (t: Template) => add(t.items.map((i) => ({ label: i.label, category: i.category, quantity: i.quantity })));
  const copyFrom = (t: { id: string; title: string }) =>
    run(async () => {
      const res = await copyPackingFrom(t.id, data.trip.id);
      return res.ok ? { ok: true } : res;
    }, tr("packing.copiedFrom", { title: t.title }));
  const tripItem = (t: (typeof others)[number]) => (
    <DropdownMenuItem key={t.id} onSelect={() => copyFrom(t)} disabled={!t.count}>
      <Copy /> <span className="truncate">{t.title}</span>
      <span className="num ms-auto text-xs text-muted">{t.count}</span>
    </DropdownMenuItem>
  );
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary">
            <Layers /> {compact ? tx("trips.form.templateLabel") : tx("packing.templatesButton")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-[70vh] w-72 overflow-y-auto">
          {recommended.length > 0 && (
            <>
              <DropdownMenuLabel>{tx("packing.templateTools.recommended")}</DropdownMenuLabel>
              {recommended.map((t) => (
                <DropdownMenuItem key={`r-${t.id ?? t.name}`} onSelect={() => apply(t)}>
                  <Sparkles className="text-accent" /> {t.name} <span className="num ms-auto text-xs text-muted">{t.items.length}</span>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuLabel>{tx("packing.addFromTemplate")}</DropdownMenuLabel>
          {BUILTIN_TEMPLATES.map((t) => (
            <DropdownMenuItem key={t.name} onSelect={() => apply(t)}>
              <Layers /> {t.name} <span className="num ms-auto text-xs text-muted">{t.items.length}</span>
            </DropdownMenuItem>
          ))}
          {data.templates.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{tx("packing.yourTemplates")}</DropdownMenuLabel>
              {data.templates.map((t) => (
                <DropdownMenuItem key={t.id} onSelect={() => apply(t)}>
                  <BookmarkPlus /> <span className="truncate">{t.name}</span> <span className="num ms-auto text-xs text-muted">{t.items.length}</span>
                </DropdownMenuItem>
              ))}
            </>
          )}
          {others.some((t) => !t.dream) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{tx("packing.copyFromTrip")}</DropdownMenuLabel>
              {others.filter((t) => !t.dream).map(tripItem)}
            </>
          )}
          {others.some((t) => t.dream) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{tx("packing.templateTools.dreamTrips")}</DropdownMenuLabel>
              {others.filter((t) => t.dream).map(tripItem)}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setManage(true)}>
            <Settings2 /> {tx("packing.templateTools.manage")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {manage && <ManageTemplates onClose={() => setManage(false)} />}
    </>
  );
}

export function SaveTemplateButton() {
  const t = useTranslations();
  const { data, run } = usePacking();
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm">
          <BookmarkPlus /> {t("packing.saveAsTemplate")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveAsTemplate(data.trip.id, name), tr("packing.templateSaved"));
            setName("");
            setOpen(false);
          }}
        >
          <p className="text-sm font-medium">{t("packing.nameTemplate")}</p>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("packing.templateNamePlaceholder")} autoFocus aria-label={t("packing.templateName")} maxLength={80} />
          <Button type="submit" size="sm" disabled={!name.trim()}>
            {t("common.save")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Manage templates
// ---------------------------------------------------------------------------

type Draft = { id?: string; name: string; items: TemplateItem[]; conditions: TemplateConditions };
const blank = (): Draft => ({ name: "", items: [], conditions: {} });
const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));

function ConditionsEditor({ value, onChange }: { value: TemplateConditions; onChange: (c: TemplateConditions) => void }) {
  const tx = useTranslations();
  const { data } = usePacking();
  const [countries, setCountries] = useState((value.countries ?? []).join(", "));
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl bg-surface-2 p-3">
      <legend className="sr-only">{tx("packing.templateTools.recommendWhen")}</legend>
      <p className="text-sm font-medium">{tx("packing.templateTools.recommendForTrip")}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tx("packing.templateTools.minBelow")} htmlFor="tc-min">
          <Input id="tc-min" inputMode="numeric" value={value.min_below ?? ""} onChange={(e) => onChange({ ...value, min_below: num(e.target.value) })} placeholder="5" />
        </Field>
        <Field label={tx("packing.templateTools.maxAbove")} htmlFor="tc-max">
          <Input id="tc-max" inputMode="numeric" value={value.max_above ?? ""} onChange={(e) => onChange({ ...value, max_above: num(e.target.value) })} placeholder="25" />
        </Field>
        <Field label={tx("packing.templateTools.minDays")} htmlFor="tc-days">
          <Input id="tc-days" inputMode="numeric" value={value.min_days ?? ""} onChange={(e) => onChange({ ...value, min_days: num(e.target.value) === null ? null : Math.max(1, Math.round(num(e.target.value)!)) })} placeholder="7" />
        </Field>
      </div>
      <Field label={tx("packing.templateTools.countries")} htmlFor="tc-countries" hint={tx("packing.templateTools.countriesExample", { codes: data.destinations.map((d) => d.code).join(", ") || "RU, GE" })}>
        <Input
          id="tc-countries"
          value={countries}
          onChange={(e) => {
            setCountries(e.target.value);
            const codes = e.target.value.toUpperCase().split(/[\s,;]+/).filter((c) => /^[A-Z]{2}$/.test(c));
            onChange({ ...value, countries: codes.length ? Array.from(new Set(codes)) : null });
          }}
          placeholder="RU, KZ"
        />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">{tx("packing.templateTools.tripType")}</span>
        <div className="flex flex-wrap gap-1.5">
          {TRIP_TYPES.map((t: TripType) => {
            const on = value.trip_types?.includes(t) ?? false;
            return (
              <FilterChip key={t} active={on} onClick={() => onChange({ ...value, trip_types: on ? (value.trip_types ?? []).filter((x) => x !== t) : [...(value.trip_types ?? []), t] })}>
                {TRIP_TYPE_LABEL[t]}
              </FilterChip>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-muted">{tx("packing.templateTools.conditionsHint")}</p>
    </fieldset>
  );
}

function TemplateEditor({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const t = useTranslations();
  const { data } = usePacking();
  const cats = Array.from(new Set([...BUILTIN_CATEGORIES, ...data.trip.prefs.categories.map((c) => c.name), ...draft.items.map((i) => i.category)]));
  const catOptions = cats.map((c) => ({ value: c, label: c }));
  const setItem = (i: number, p: Partial<TemplateItem>) => onChange({ ...draft, items: draft.items.map((it, j) => (j === i ? { ...it, ...p } : it)) });
  return (
    <div className="flex flex-col gap-4">
      <Field label={t("packing.categoryTools.name")} htmlFor="tpl-name">
        <Input id="tpl-name" value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} maxLength={80} placeholder={t("packing.templateTools.namePlaceholder")} />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">{t("packing.templates.items", { itemsCount: draft.items.length })}</span>
        <ul className="flex flex-col gap-1.5">
          {draft.items.map((it, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <Input value={it.label} onChange={(e) => setItem(i, { label: e.target.value })} aria-label={t("packing.item.name")} className="h-9 min-w-40 flex-1" maxLength={120} />
              <Combobox value={it.category} onChange={(c) => setItem(i, { category: c })} options={catOptions} aria-label={t("packing.category")} placeholder={t("packing.category")} searchPlaceholder={t("packing.findCategory")} emptyText={t("packing.noCategoryFound")} className="h-9 w-40" />
              <Stepper value={it.quantity ?? 1} onChange={(q) => setItem(i, { quantity: q > 1 ? q : undefined })} label={t("packing.item.quantity")} />
              <Button variant="ghost" size="icon-sm" aria-label={t("packing.item.remove", { name: it.label || "item" })} onClick={() => onChange({ ...draft, items: draft.items.filter((_, j) => j !== i) })}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="sm" className="self-start" onClick={() => onChange({ ...draft, items: [...draft.items, { label: "", category: "General" }] })} disabled={draft.items.length >= 300}>
          <Plus /> {t("packing.templateTools.addItem")}
        </Button>
      </div>
      <ConditionsEditor value={draft.conditions} onChange={(c) => onChange({ ...draft, conditions: c })} />
    </div>
  );
}

function ManageTemplates({ onClose }: { onClose: () => void }) {
  const tx = useTranslations();
  const { data, run } = usePacking();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Draft | null>(null);
  const valid = draft && draft.name.trim() && draft.items.every((i) => i.label.trim());
  const save = () => {
    if (!draft || !valid) return;
    const payload = { name: draft.name.trim(), items: draft.items.map((i) => ({ ...i, label: i.label.trim() })), conditions: draft.conditions };
    run(() => (draft.id ? updateTemplate(draft.id, payload) : createTemplate(payload)), draft.id ? tr("packing.templateSaved") : tr("packing.toasts.templateCreated"));
    setDraft(null);
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={draft ? (draft.id ? tx("packing.templates.editTemplate") : tx("packing.templateTools.newTemplate")) : tx("packing.templateTools.manage")}
      className="sm:max-w-2xl"
      footer={
        draft ? (
          <>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              {tx("packing.templateTools.back")}
            </Button>
            <Button onClick={save} disabled={!valid}>
              {tx("packing.templateTools.saveTemplate")}
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={onClose}>
            {tx("packing.templateTools.done")}
          </Button>
        )
      }
    >
      {draft ? (
        <TemplateEditor draft={draft} onChange={setDraft} />
      ) : (
        <div className="flex flex-col gap-4">
          <Button className="self-start" onClick={() => setDraft(blank())}>
            <Plus /> {tx("packing.templateTools.newTemplate")}
          </Button>
          <section>
            <h3 className="eyebrow mb-1.5">{tx("packing.yourTemplates")}</h3>
            {!data.templates.length && <p className="text-sm text-muted">{tx("packing.templateTools.noneYet")}</p>}
            <ul className="flex flex-col gap-1">
              {data.templates.map((t) => (
                <li key={t.id} className="flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-ink/[0.03]">
                  <button type="button" className="min-w-0 flex-1 text-start" onClick={() => setDraft({ id: t.id, name: t.name, items: t.items, conditions: t.conditions })}>
                    <span className="block truncate text-sm font-medium">{t.name}</span>
                    <span className="block text-xs text-muted">
                      {tr("units.items", { count: t.items.length })}
                      {hasConditions(t.conditions) ? ` · ${tr("packing.templateTools.recommendedAuto")}` : ""}
                    </span>
                  </button>
                  <Button variant="ghost" size="icon-sm" aria-label={tx("packing.templateTools.duplicateNamed", { name: t.name })} onClick={() => run(() => duplicateTemplate(t.id!), tr("packing.toasts.templateDuplicated"))}>
                    <CopyPlus />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tx("entry.deleteItem", { item: t.name })}
                    onClick={async () => (await confirm({ title: tx("packing.deleteTemplateTitle", { name: t.name }), confirmLabel: tx("packing.deleteTemplate") })) && run(() => deleteTemplate(t.id!), tr("packing.templateDeleted"))}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="eyebrow mb-1.5">{tx("packing.templateTools.builtIn")}</h3>
            <ul className="flex flex-col gap-1">
              {BUILTIN_TEMPLATES.map((t) => (
                <li key={t.name} className={cn("flex items-center gap-2 rounded-lg px-1 py-1.5")}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{t.name}</span>
                    <span className="block text-xs text-muted">{tr("units.items", { count: t.items.length })}</span>
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => setDraft({ name: tx("packing.templates.myCopy", { name: t.name }), items: t.items, conditions: t.conditions })}>
                    <CopyPlus /> {tx("packing.templateTools.duplicateToEdit")}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </ResponsiveDialog>
  );
}
