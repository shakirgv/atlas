"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { Loader2, MapPin, Search, SmilePlus } from "lucide-react";
import { toast } from "sonner";
import { addCustomItem, createCollection, updateCollection, type CollectionItemFields } from "@/actions/collections";
import { createPlace } from "@/actions/places";
import type { ItemStatus } from "@/lib/collections";
import type { LinkOptions } from "@/lib/server/collections";
import { countryFlag, countryName } from "@/lib/countries";
import { fmtDate } from "@/lib/dates";
import { matchesName } from "@/lib/normalize-name";
import { useGeocode } from "@/hooks/use-geocode";
import type { ActionResult } from "@/lib/types";
import { Emoji } from "@/components/common/emoji";
import { EmojiPicker } from "@/components/common/emoji-picker";
import { DatePicker } from "@/components/forms/date-picker";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

export const STATUS_LABEL: Record<ItemStatus, string> = {
  get visited() { return tr("collections.statuses.visited"); },
  get planned() { return tr("collections.statuses.planned"); },
  get wishlist() { return tr("collections.statuses.wishlist"); },
};
export const STATUS_COLOR: Record<ItemStatus | "none", string> = { visited: "var(--visited)", planned: "var(--planned)", wishlist: "var(--wishlist)", none: "var(--dream)" };

type StatusChoice = ItemStatus | "none";

export type ItemFormValues = { status: ItemStatus | null; visited_on: string | null; place_id: string | null; memory_id: string | null; trip_id: string | null; note: string | null; name?: string };

/** One item's status, visit date, links (trip, place, memory) and note. */
export function ItemDialog({
  open,
  onOpenChange,
  title,
  description,
  initial,
  derivedHint,
  links,
  editName,
  onSave,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  initial: ItemFormValues;
  /** "Planned because Red Square is on a planned trip": shown while nothing is stored. */
  derivedHint?: string | null;
  links: LinkOptions;
  /** Items of my own collections can be renamed. */
  editName?: boolean;
  onSave: (values: CollectionItemFields & { name?: string }) => Promise<ActionResult>;
  children?: React.ReactNode;
}) {
  const tx = useTranslations();
  const [v, setV] = useState<ItemFormValues>(initial);
  const [pending, start] = useTransition();
  const status: StatusChoice = v.status ?? "none";
  const tripPlaces = useMemo(() => links.places.filter((p) => !v.trip_id || p.tripId === v.trip_id), [links.places, v.trip_id]);
  const tripMemories = useMemo(() => links.memories.filter((m) => !v.trip_id || m.tripId === v.trip_id), [links.memories, v.trip_id]);
  const set = (patch: Partial<ItemFormValues>) => setV((cur) => ({ ...cur, ...patch }));
  const save = () =>
    start(async () => {
      const res = await onSave({ ...v, ...(editName ? { name: v.name ?? "" } : {}) });
      if (!res.ok) return void toast.error(res.error);
      toast.success(tx("collections.itemDialog.saved"));
      onOpenChange(false);
    });
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {tx("common.cancel")}
          </Button>
          <Button onClick={save} disabled={pending}>
            {pending && <Loader2 className="animate-spin" />} {tx("common.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {editName && (
          <Field label={tx("collections.itemDialog.name")} htmlFor="item-name">
            <Input id="item-name" value={v.name ?? ""} maxLength={200} onChange={(e) => set({ name: e.target.value })} />
          </Field>
        )}
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">{tx("collections.filters.status")}</span>
          <Segmented<StatusChoice>
            value={status}
            onChange={(s) => set({ status: s === "none" ? null : s })}
            options={[
              { value: "visited", label: tx("collections.statuses.visited") },
              { value: "planned", label: tx("stats.planned") },
              { value: "wishlist", label: tx("collections.statuses.wishlist") },
              { value: "none", label: tx("collections.statuses.none") },
            ]}
          />
          {derivedHint && !v.status && <p className="text-xs text-muted">{derivedHint}</p>}
        </div>
        {v.status === "visited" && (
          <Field label={tx("collections.itemDialog.visitedOn")} htmlFor="item-visited">
            <DatePicker id="item-visited" value={v.visited_on ?? ""} onChange={(d) => set({ visited_on: d || null })} clearable aria-label={tx("collections.itemDialog.visitedOn")} />
          </Field>
        )}
        <Field label={tx("collections.itemDialog.trip")} htmlFor="item-trip">
          <NativeSelect id="item-trip" value={v.trip_id ?? ""} onChange={(e) => set({ trip_id: e.target.value || null })}>
            <option value="">{tx("collections.itemDialog.noTrip")}</option>
            {links.trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx("collections.itemDialog.place")} htmlFor="item-place">
            <NativeSelect id="item-place" value={v.place_id ?? ""} onChange={(e) => set({ place_id: e.target.value || null })}>
              <option value="">{tx("collections.itemDialog.noPlace")}</option>
              {tripPlaces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.cityName ? ` · ${p.cityName}` : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={tx("collections.review.kindMemory")} htmlFor="item-memory">
            <NativeSelect id="item-memory" value={v.memory_id ?? ""} onChange={(e) => set({ memory_id: e.target.value || null })}>
              <option value="">{tx("collections.itemDialog.noMemory")}</option>
              {tripMemories.map((m) => (
                <option key={m.id} value={m.id}>
                  {fmtDate(m.date)}
                  {m.title ? ` · ${m.title}` : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label={tx("collections.itemDialog.note")} htmlFor="item-note">
          <Textarea id="item-note" rows={3} maxLength={2000} value={v.note ?? ""} onChange={(e) => set({ note: e.target.value || null })} />
        </Field>
        {children}
      </div>
    </ResponsiveDialog>
  );
}

/** New collection, or a rename: name, emoji icon and description. */
export function CollectionDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (open: boolean) => void; initial: { id: string; name: string; icon: string | null; description: string | null } | null }) {
  const t = useTranslations();
  const [name, setName] = useState(initial?.name ?? "");
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? null);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const input = { name, icon, description };
      const res = initial ? await updateCollection(initial.id, input) : await createCollection(input);
      if (!res.ok) return void toast.error(res.error);
      toast.success(initial ? t("collections.collectionDialog.saved") : t("collections.collectionDialog.created"));
      onOpenChange(false);
    });
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={initial ? t("collections.collectionDialog.editTitle") : t("collections.newCollection")}
      description={t("collections.collectionDialog.description")}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button onClick={save} disabled={pending || !name.trim()}>
            {pending && <Loader2 className="animate-spin" />} {initial ? t("common.save") : t("collections.collectionDialog.create")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-end gap-3">
          <EmojiPicker onPick={setIcon}>
            <Button type="button" variant="secondary" size="icon" aria-label={icon ? t("collections.collectionDialog.changeIcon") : t("collections.collectionDialog.pickIcon")}>
              {icon ? <Emoji emoji={icon} className="text-xl" /> : <SmilePlus />}
            </Button>
          </EmojiPicker>
          <Field label={t("collections.itemDialog.name")} htmlFor="collection-name" className="flex-1">
            <Input id="collection-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={t("collections.collectionDialog.namePlaceholder")} autoFocus />
          </Field>
        </div>
        <Field label={t("collections.collectionDialog.descriptionLabel")} htmlFor="collection-description">
          <Textarea id="collection-description" rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
    </ResponsiveDialog>
  );
}

/** Adds to my own collection: one of my Atlas places, or any location from the search. */
export function AddItemDialog({ open, onOpenChange, collectionId, links, existing }: { open: boolean; onOpenChange: (open: boolean) => void; collectionId: string; links: LinkOptions; existing: Set<string> }) {
  const t = useTranslations();
  const [mode, setMode] = useState<"places" | "search">("places");
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const { results, loading, error } = useGeocode(query, { enabled: mode === "search" });
  const places = useMemo(() => links.places.filter((p) => !existing.has(`place:${p.id}`) && (matchesName(p.name, query) || matchesName(p.cityName, query))).slice(0, 60), [links.places, query, existing]);
  const add = (input: Parameters<typeof addCustomItem>[1]) =>
    start(async () => {
      const res = await addCustomItem(collectionId, input);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("collections.addItem.added", { name: input.name }));
    });
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("collections.addItem.title")}
      description={t("collections.addItem.description")}
      footer={
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          {t("common.done")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "places", label: t("collections.addItem.myPlaces") },
            { value: "search", label: t("collections.addItem.searchLocation") },
          ]}
        />
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={mode === "places" ? t("collections.addItem.searchPlaces") : t("collections.addItem.searchAnywhere")} aria-label={t("common.search")} className="ps-9" autoFocus />
        </div>
        <ul className="flex max-h-[50vh] flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {mode === "places" &&
            (places.length ? (
              places.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={pending}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-start text-sm hover:bg-surface-2"
                    onClick={() => add({ name: p.name, country_code: p.code, lat: p.lat, lng: p.lng, place_id: p.id, status: p.status === "visited" ? "visited" : p.status === "planned" ? "planned" : "wishlist" })}
                  >
                    <span aria-hidden>{countryFlag(p.code)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {p.name}
                      <span className="text-muted"> · {p.cityName}</span>
                    </span>
                    <MapPin className="size-3.5 text-muted" aria-hidden />
                  </button>
                </li>
              ))
            ) : (
              <li className="px-3 py-6 text-center text-sm text-muted">{t("collections.addItem.noPlaces")}</li>
            ))}
          {mode === "search" &&
            (query.trim().length < 2 ? (
              <li className="px-3 py-6 text-center text-sm text-muted">{t("collections.addItem.typeMore")}</li>
            ) : loading && !results.length ? (
              <li className="flex justify-center px-3 py-6 text-muted">
                <Loader2 className="size-4 animate-spin" aria-label={t("collections.addItem.searching")} />
              </li>
            ) : results.length ? (
              results
                .filter((r) => !existing.has(`geo:${r.id}`))
                .map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      disabled={pending}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-start text-sm hover:bg-surface-2"
                      onClick={() => add({ name: r.name, country_code: r.countryCode, lat: r.lat, lng: r.lng, source: r.id.slice(0, 60), status: null })}
                    >
                      <span aria-hidden>{countryFlag(r.countryCode)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{r.name}</span>
                        <span className="block truncate text-xs text-muted">{r.label}</span>
                      </span>
                    </button>
                  </li>
                ))
            ) : (
              <li className="px-3 py-6 text-center text-sm text-muted">{error ?? t("common.noResults")}</li>
            ))}
        </ul>
      </div>
    </ResponsiveDialog>
  );
}

/** A UNESCO site (or a wonder) as a Want to go place in one of my trips' cities. */
export function AddToTripDialog({ open, onOpenChange, item, trips }: { open: boolean; onOpenChange: (open: boolean) => void; item: { name: string; lat: number; lng: number; countries: string[] }; trips: LinkOptions["trips"] }) {
  const tx = useTranslations();
  // Trips with a city in the site's country first.
  const sorted = useMemo(() => {
    const here = (t: LinkOptions["trips"][number]) => t.cities.some((c) => item.countries.includes(c.code));
    return trips.filter((t) => t.cities.length).sort((a, b) => Number(here(b)) - Number(here(a)) || (b.start ?? "").localeCompare(a.start ?? ""));
  }, [trips, item.countries]);
  const [tripId, setTripId] = useState(sorted[0]?.id ?? "");
  const cities = useMemo(() => {
    const list = sorted.find((t) => t.id === tripId)?.cities ?? [];
    return [...list].sort((a, b) => Number(item.countries.includes(b.code)) - Number(item.countries.includes(a.code)));
  }, [sorted, tripId, item.countries]);
  const [cityId, setCityId] = useState(cities[0]?.id ?? "");
  const [pending, start] = useTransition();
  const effectiveCity = cities.some((c) => c.id === cityId) ? cityId : (cities[0]?.id ?? "");
  const save = () =>
    start(async () => {
      const res = await createPlace({ name: item.name.slice(0, 160), city_id: effectiveCity, category: "sight", status: "want", lat: item.lat, lng: item.lng });
      if (!res.ok) return void toast.error(res.error);
      toast.success(tx("collections.addToTrip.added", { name: item.name }));
      onOpenChange(false);
    });
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={tx("collections.addToTrip.title")}
      description={tx("collections.addToTrip.description", { name: item.name })}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {tx("common.cancel")}
          </Button>
          <Button onClick={save} disabled={pending || !effectiveCity}>
            {pending && <Loader2 className="animate-spin" />} {tx("collections.addToTrip.submit")}
          </Button>
        </>
      }
    >
      {sorted.length ? (
        <div className="flex flex-col gap-4">
          <Field label={tx("collections.itemDialog.trip")} htmlFor="add-trip">
            <NativeSelect id="add-trip" value={tripId} onChange={(e) => setTripId(e.target.value)}>
              {sorted.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={tx("collections.addToTrip.city")} htmlFor="add-city">
            <NativeSelect id="add-city" value={effectiveCity} onChange={(e) => setCityId(e.target.value)}>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {countryFlag(c.code)} {c.name}
                  {c.code ? ` · ${countryName(c.code)}` : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
      ) : (
        <p className="text-sm text-muted">{tx("collections.addToTrip.noTrips")}</p>
      )}
    </ResponsiveDialog>
  );
}
