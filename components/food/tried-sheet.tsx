"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { dishPlaceOptions, logDish, markTried } from "@/actions/food";
import { COUNTRIES, countryName, primaryCurrency } from "@/lib/countries";
import { cityOnDate, DISH_CATEGORIES, DISH_CATEGORY_META, type DishCategory } from "@/lib/food";
import { CURRENCIES } from "@/lib/money";
import { todayIso } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { DatePicker } from "@/components/forms/date-picker";
import { PhotoDropzone, type PendingFile } from "@/components/upload/photo-dropzone";
import { StarRatingInput } from "@/components/common/star-rating";
import { useWorkspace } from "@/components/shell/workspace";
import { uploadDishPhotos } from "./dish-bits";
import { compareText } from "@/lib/format";

/** A dish already on my list; null to log a new one. */
export type TriedTarget = { id: string; name: string; country_code: string; category: DishCategory } | null;
export type TriedPreset = { date?: string | null; cityId?: string | null; countryCode?: string | null };

const NO_CITY = "";
export const COUNTRY_OPTIONS = COUNTRIES.map((c) => ({ value: c.cca2, label: c.name, prefix: c.flag })).sort((a, b) => compareText(a.label, b.label));

/** The cities of my trips, "Moscow · Russia 2026", latest first. */
export function useTripCities() {
  const ws = useWorkspace();
  const tripOf = useMemo(() => new Map(ws.countries.map((c) => [c.id, c.trip_id])), [ws.countries]);
  const tripTitle = useMemo(() => new Map(ws.trips.map((t) => [t.id, t.title])), [ws.trips]);
  return useMemo(
    () =>
      ws.cities
        .map((c) => ({ ...c, label: `${c.name} · ${tripTitle.get(tripOf.get(c.trip_country_id) ?? "") ?? ""}` }))
        .sort((a, b) => (b.arrive_date ?? "").localeCompare(a.arrive_date ?? "") || compareText(a.name, b.name)),
    [ws.cities, tripOf, tripTitle],
  );
}

/** The places of a trip city, for the optional place. */
export function useCityPlaces(cityId: string | null) {
  // Kept with the city they belong to, so another city's places never show while the new ones load.
  const [loaded, setLoaded] = useState<{ cityId: string; places: { id: string; name: string }[] } | null>(null);
  useEffect(() => {
    if (!cityId) return;
    let live = true;
    void dishPlaceOptions(cityId).then((r) => live && setLoaded({ cityId, places: r.ok ? r.data : [] }));
    return () => {
      live = false;
    };
  }, [cityId]);
  return cityId && loaded?.cityId === cityId ? loaded.places : [];
}

/**
 * "Tried it": date (today, or the day it's opened for), city (worked out from the date across my trips), place,
 * rating, photo, price and a note. For a new dish it also asks the name, country and category.
 */
export function TriedSheet({ dish, preset, onClose }: { dish: TriedTarget; preset?: TriedPreset; onClose: () => void }) {
  const ws = useWorkspace();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<DishCategory>("main");
  const [date, setDate] = useState(preset?.date ?? todayIso());
  const [countryCode, setCountryCode] = useState(dish?.country_code ?? preset?.countryCode ?? "");
  const code = dish?.country_code ?? countryCode;

  const cities = useTripCities();
  const auto = useMemo(() => cityOnDate(date, ws.trips, ws.countries, ws.cities, code || null)?.cityId ?? null, [date, ws.trips, ws.countries, ws.cities, code]);
  const [picked, setPicked] = useState<string | null>(preset?.cityId ?? null);
  const cityChoice = picked ?? auto ?? NO_CITY;
  const city = cities.find((c) => c.id === cityChoice) ?? null;
  const [cityName, setCityName] = useState("");
  const [placeId, setPlaceId] = useState("");
  const places = useCityPlaces(city?.id ?? null);
  const [rating, setRating] = useState<number | null>(null);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("");
  const [note, setNote] = useState("");

  const localCurrency = primaryCurrency(code || city?.country_code) ?? ws.baseCurrency;
  const priceValue = price.trim() ? Number(price.replace(",", ".")) : null;
  const priceInvalid = priceValue !== null && (!Number.isFinite(priceValue) || priceValue < 0);
  const canSave = !pending && Boolean(date) && !priceInvalid && (dish ? true : Boolean(name.trim()) && Boolean(code));

  const save = () =>
    start(async () => {
      const tried = {
        tried_on: date,
        city_id: city?.id ?? null,
        city_name: city ? null : cityName.trim() || null,
        place_id: city && placeId ? placeId : null,
        rating,
        price: priceValue,
        currency: priceValue !== null ? currency || localCurrency : null,
        notes: note.trim() || null,
      };
      let id: string;
      let label = dish?.name ?? name.trim();
      if (dish) {
        const res = await markTried(dish.id, tried);
        if (!res.ok) return void toast.error(res.error);
        id = dish.id;
      } else {
        const res = await logDish({ name: name.trim(), country_code: code, category, status: "tried", flags: [], ...tried });
        if (!res.ok) return void toast.error(res.error);
        id = res.data.id;
        if (res.data.mergedInto) label = res.data.mergedInto;
        if (res.data.mergedInto) toast.message(`${res.data.mergedInto} was on your To-try list, so that one is ticked off.`);
      }
      const up = await uploadDishPhotos(ws.userId, id, files.map((f) => f.file));
      if (up.error) toast.error(up.error);
      else if (up.failed) toast.error(up.failed === 1 ? "1 photo failed to upload" : `${up.failed} photos failed to upload`);
      toast.success(`${label}: tried`);
      router.refresh();
      onClose();
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={dish ? `Tried ${dish.name}` : "Add a dish you tried"}
      description={dish ? `${countryName(dish.country_code)} · ${DISH_CATEGORY_META[dish.category].label}` : "It goes to your Food log as Tried."}
      className="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!canSave}>
            <Check /> {pending ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        {!dish && (
          <>
            <Field label="Dish" htmlFor="tried-name">
              <Input id="tried-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Borscht, pho, baklava…" autoFocus maxLength={120} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Country" htmlFor="tried-country">
                <Combobox id="tried-country" value={code} onChange={setCountryCode} options={COUNTRY_OPTIONS} placeholder={city ? countryName(city.country_code) : "Pick a country"} searchPlaceholder="Search countries" emptyText="No such country" aria-label="Country" />
              </Field>
              <Field label="Category" htmlFor="tried-category">
                <NativeSelect id="tried-category" value={category} onChange={(e) => setCategory(e.target.value as DishCategory)}>
                  {DISH_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {DISH_CATEGORY_META[c].label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date" htmlFor="tried-date">
            <DatePicker id="tried-date" value={date} onChange={setDate} aria-label="Date" />
          </Field>
          <Field label="City" htmlFor="tried-city" hint={!picked && auto ? "From your trip on that day" : undefined}>
            <NativeSelect
              id="tried-city"
              value={cityChoice}
              onChange={(e) => {
                setPicked(e.target.value);
                setPlaceId("");
                const c = cities.find((x) => x.id === e.target.value);
                if (c && !dish && !countryCode) setCountryCode(c.country_code);
              }}
            >
              <option value={NO_CITY}>Not on a trip</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        {city ? (
          places.length > 0 && (
            <Field label="Place (optional)" htmlFor="tried-place">
              <NativeSelect id="tried-place" value={placeId} onChange={(e) => setPlaceId(e.target.value)}>
                <option value="">No place</option>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )
        ) : (
          <Field label="City name (optional)" htmlFor="tried-city-name">
            <Input id="tried-city-name" value={cityName} onChange={(e) => setCityName(e.target.value)} placeholder="Where was it?" maxLength={120} />
          </Field>
        )}
        <Field label="Rating">
          <StarRatingInput value={rating} onChange={setRating} />
        </Field>
        <Field label="Photo">
          <PhotoDropzone files={files} onChange={(f) => setFiles(f.slice(0, 5))} disabled={pending} compact />
        </Field>
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <Field label="Price (optional)" htmlFor="tried-price" error={priceInvalid ? "Use a number like 4.50" : undefined}>
            <Input id="tried-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Amount" />
          </Field>
          <Field label="Currency" htmlFor="tried-currency">
            <NativeSelect id="tried-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="">{localCurrency}</option>
              {CURRENCIES.filter((c) => c !== localCurrency).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="tried-note">
          <Textarea id="tried-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="How was it? Where exactly?" rows={2} maxLength={2000} />
        </Field>
      </div>
    </ResponsiveDialog>
  );
}
