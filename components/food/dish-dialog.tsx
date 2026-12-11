"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { TriangleAlert } from "lucide-react";
import { createDish, deleteDish, updateDish } from "@/actions/food";
import { countryName, primaryCurrency } from "@/lib/countries";
import { DISH_CATEGORIES, DISH_CATEGORY_META, DISH_FLAG_LABELS, DISH_FLAGS, DISH_STATUS_LABELS, DISH_STATUSES, findDishDuplicate, type DishCategory, type DishFlag, type DishStatus, type DishView } from "@/lib/food";
import { CURRENCIES } from "@/lib/money";
import { todayIso } from "@/lib/dates";
import type { PhotoView } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { InlineConfirmButton } from "@/components/ui/confirm";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { FilterChip, Segmented } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { DatePicker } from "@/components/forms/date-picker";
import { PhotoGrid } from "@/components/photos/photo-grid";
import { PhotoDropzone, type PendingFile } from "@/components/upload/photo-dropzone";
import { StarRatingInput } from "@/components/common/star-rating";
import { useWorkspace } from "@/components/shell/workspace";
import { AiChip, uploadDishPhotos } from "./dish-bits";
import { COUNTRY_OPTIONS, useCityPlaces, useTripCities } from "./tried-sheet";

/**
 * Add a dish by hand, or edit one: every field of the Food log, its photos, and delete. A name that looks like a
 * dish already on the list (same country) is flagged before saving.
 */
export function DishDialog({ dish, photos = [], existing, defaults, onClose }: { dish: DishView | null; photos?: PhotoView[]; existing: readonly DishView[]; defaults?: { countryCode?: string | null; status?: DishStatus }; onClose: () => void }) {
  const ws = useWorkspace();
  const router = useRouter();
  const [pending, start] = useTransition();
  const cities = useTripCities();
  const [name, setName] = useState(dish?.name ?? "");
  const [localName, setLocalName] = useState(dish?.local_name ?? "");
  const [translit, setTranslit] = useState(dish?.transliteration ?? "");
  const [code, setCode] = useState(dish?.country_code ?? defaults?.countryCode ?? "");
  const [category, setCategory] = useState<DishCategory>(dish?.category ?? "main");
  const [description, setDescription] = useState(dish?.description ?? "");
  const [flags, setFlags] = useState<DishFlag[]>(dish?.flags ?? []);
  const [status, setStatus] = useState<DishStatus>(dish?.status ?? defaults?.status ?? "to_try");
  const [date, setDate] = useState(dish?.tried_on ?? todayIso());
  const [cityId, setCityId] = useState(dish?.city_id ?? "");
  const [cityName, setCityName] = useState(dish?.city_name ?? "");
  const [placeId, setPlaceId] = useState(dish?.place_id ?? "");
  const places = useCityPlaces(cityId || null);
  const [rating, setRating] = useState<number | null>(dish?.rating ?? null);
  const [price, setPrice] = useState(dish?.price != null ? String(dish.price) : "");
  const [currency, setCurrency] = useState(dish?.currency ?? "");
  const [notes, setNotes] = useState(dish?.notes ?? "");
  const [files, setFiles] = useState<PendingFile[]>([]);

  const tried = status === "tried";
  const dup = useMemo(() => (name.trim() && code ? findDishDuplicate({ name, local_name: localName, transliteration: translit, country_code: code }, existing, dish?.id) : null), [name, localName, translit, code, existing, dish?.id]);
  const localCurrency = primaryCurrency(code) ?? ws.baseCurrency;
  const priceValue = price.trim() ? Number(price.replace(",", ".")) : null;
  const priceInvalid = priceValue !== null && (!Number.isFinite(priceValue) || priceValue < 0);
  const canSave = !pending && Boolean(name.trim()) && Boolean(code) && !priceInvalid && (!tried || Boolean(date));

  const save = () =>
    start(async () => {
      const input = {
        name: name.trim(),
        local_name: localName.trim() || null,
        transliteration: translit.trim() || null,
        country_code: code,
        category,
        description: description.trim() || null,
        flags,
        status,
        tried_on: tried ? date : null,
        city_id: cityId || null,
        city_name: cityId ? null : cityName.trim() || null,
        place_id: cityId && placeId ? placeId : null,
        rating: tried ? rating : null,
        price: priceValue,
        currency: priceValue !== null ? currency || localCurrency : null,
        notes: notes.trim() || null,
      };
      // A flagged duplicate was seen on screen: saving now means "save anyway".
      const opts = { allowDuplicate: Boolean(dup) };
      const res = dish ? await updateDish(dish.id, input, opts) : await createDish(input, opts);
      if (!res.ok) return void toast.error(res.error);
      const id = dish ? dish.id : (res as { ok: true; data: { id: string } }).data.id;
      const up = await uploadDishPhotos(ws.userId, id, files.map((f) => f.file));
      if (up.error) toast.error(up.error);
      else if (up.failed) toast.error(up.failed === 1 ? "1 photo failed to upload" : `${up.failed} photos failed to upload`);
      toast.success(dish ? "Dish saved" : `${input.name} added`);
      router.refresh();
      onClose();
    });

  const remove = () =>
    start(async () => {
      if (!dish) return;
      const res = await deleteDish(dish.id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${dish.name} deleted`);
      router.refresh();
      onClose();
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={dish ? dish.name : "Add a dish"}
      description={dish ? `${countryName(dish.country_code)} · ${DISH_CATEGORY_META[dish.category].label}` : "A dish to try, or one you already had."}
      className="max-w-xl"
      footer={
        <>
          {dish && <InlineConfirmButton onConfirm={remove} disabled={pending} className="mr-auto" />}
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!canSave}>
            {pending ? "Saving…" : dup ? "Save anyway" : dish ? "Save changes" : "Add dish"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        {dish?.source === "ai" && (
          <div>
            <AiChip />
          </div>
        )}
        <Field label="Name (English)" htmlFor="dish-name">
          <Input id="dish-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Borscht" autoFocus={!dish} maxLength={120} />
        </Field>
        {dup && (
          <p className="flex items-start gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm" role="alert">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-planned" aria-hidden />
            <span>
              Looks like <b>{dup.name}</b>, already on your {countryName(dup.country_code)} list ({DISH_STATUS_LABELS[dup.status].toLowerCase()}).
            </span>
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Local name" htmlFor="dish-local">
            <Input id="dish-local" value={localName} onChange={(e) => setLocalName(e.target.value)} placeholder="Борщ" maxLength={120} />
          </Field>
          <Field label="Transliteration" htmlFor="dish-translit">
            <Input id="dish-translit" value={translit} onChange={(e) => setTranslit(e.target.value)} placeholder="borshch" maxLength={120} />
          </Field>
          <Field label="Country" htmlFor="dish-country">
            <Combobox id="dish-country" value={code} onChange={setCode} options={COUNTRY_OPTIONS} placeholder="Pick a country" searchPlaceholder="Search countries" emptyText="No such country" aria-label="Country" />
          </Field>
          <Field label="Category" htmlFor="dish-category">
            <NativeSelect id="dish-category" value={category} onChange={(e) => setCategory(e.target.value as DishCategory)}>
              {DISH_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {DISH_CATEGORY_META[c].label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label="Short description" htmlFor="dish-description">
          <Textarea id="dish-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Beetroot soup with sour cream" rows={2} maxLength={500} />
        </Field>
        <Field label="Dietary">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dietary">
            {DISH_FLAGS.map((f) => (
              <FilterChip key={f} active={flags.includes(f)} onClick={() => setFlags((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]))}>
                {DISH_FLAG_LABELS[f]}
              </FilterChip>
            ))}
          </div>
        </Field>
        <Field label="Status">
          <Segmented value={status} onChange={setStatus} options={DISH_STATUSES.map((s) => ({ value: s, label: DISH_STATUS_LABELS[s] }))} className="self-start" />
        </Field>
        {tried && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tried on" htmlFor="dish-date">
                <DatePicker id="dish-date" value={date} onChange={setDate} aria-label="Tried on" />
              </Field>
              <Field label="Rating">
                <StarRatingInput value={rating} onChange={setRating} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="City" htmlFor="dish-city">
                <NativeSelect
                  id="dish-city"
                  value={cityId}
                  onChange={(e) => {
                    setCityId(e.target.value);
                    setPlaceId("");
                  }}
                >
                  <option value="">Not on a trip</option>
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              {cityId ? (
                <Field label="Place (optional)" htmlFor="dish-place">
                  <NativeSelect id="dish-place" value={placeId} onChange={(e) => setPlaceId(e.target.value)} disabled={!places.length}>
                    <option value="">{places.length ? "No place" : "No places in this city"}</option>
                    {places.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              ) : (
                <Field label="City name (optional)" htmlFor="dish-city-name">
                  <Input id="dish-city-name" value={cityName} onChange={(e) => setCityName(e.target.value)} maxLength={120} />
                </Field>
              )}
            </div>
          </>
        )}
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <Field label="Price (optional)" htmlFor="dish-price" error={priceInvalid ? "Use a number like 4.50" : undefined}>
            <Input id="dish-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Amount" />
          </Field>
          <Field label="Currency" htmlFor="dish-currency">
            <NativeSelect id="dish-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="">{localCurrency}</option>
              {CURRENCIES.filter((c) => c !== localCurrency).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label="Notes" htmlFor="dish-notes">
          <Textarea id="dish-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
        </Field>
        <Field label="Photos">
          {dish ? <PhotoGrid photos={photos} entityType="dish" entityId={dish.id} columns="grid-cols-3 sm:grid-cols-4" /> : <PhotoDropzone files={files} onChange={(f) => setFiles(f.slice(0, 10))} disabled={pending} compact />}
        </Field>
      </div>
    </ResponsiveDialog>
  );
}
