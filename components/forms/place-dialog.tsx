"use client";
import type React from "react";
import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CopyCheck, Loader2, MapPin, NotebookPen, Search, Star } from "lucide-react";
import { toast } from "sonner";
import { createPlace, loadCityPlaces, updatePlace } from "@/actions/places";
import { placeSchema, type z } from "@/lib/validation";
import { PICKABLE_STATUSES } from "@/lib/place-status";
import { similarPlaces } from "@/lib/place-duplicates";
import { PLACE_CATEGORIES, type Place, type PlaceStatus } from "@/lib/types";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { PLACE_STATUS_META } from "@/lib/status";
import { CURRENCIES } from "@/lib/money";
import { primaryCurrency } from "@/lib/countries";
import { todayIso } from "@/lib/dates";
import { centroid, cityAfterCountryChange, citiesOf, dialogCountries, initialLocation, locationPoints } from "@/lib/place-location";
import { cn } from "@/lib/utils";
import { usePlaceMoney } from "@/hooks/use-place-money";
import { CostText } from "@/components/places/place-bits";
import { useAutoCover } from "@/hooks/use-auto-cover";
import { useGeocode } from "@/hooks/use-geocode";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { MapView } from "@/components/map/map";
import { useWorkspace } from "@/components/shell/workspace";
import { ChoiceChips, FormSection, SubmitButton } from "./form-bits";

type In = z.input<typeof placeSchema>;
type Out = z.output<typeof placeSchema>;
type Saved = { id: string; name: string; city_id: string; lat: number | null; lng: number | null; status: string; address: string | null };

const MIGRATION_PLANNING_NOTE = "Saved. The visit time, ticket and must-see details need one more SQL step: run supabase/migrations/020_place_planning.sql in the Supabase SQL editor, then save again.";

const filled = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

/** Places already saved in a city, loaded once per city while adding, so a similar name can point at the one that exists. */
function useCityPlaces(cityId: string, enabled: boolean) {
  const [byCity, setByCity] = useState<Record<string, Saved[]>>({});
  useEffect(() => {
    if (!enabled || !cityId || byCity[cityId]) return;
    let alive = true;
    void loadCityPlaces(cityId).then((res) => {
      if (alive && res.ok) setByCity((m) => ({ ...m, [cityId]: res.data }));
    });
    return () => {
      alive = false;
    };
  }, [cityId, enabled, byCity]);
  return byCity[cityId] ?? [];
}

export function PlaceDialog({
  open,
  onOpenChange,
  place,
  cityId,
  tripCountryId,
  onSaved,
  openSection,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  place?: Place | null;
  cityId?: string | null;
  /** The country the dialog starts on, when no city is given (a country filter or page). */
  tripCountryId?: string | null;
  onSaved?: (id: string) => void;
  /** Opens the dialog with this section expanded (the drawer's "Add details" link). */
  openSection?: "visit" | null;
}) {
  const ws = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const autoCover = useAutoCover();
  const money = usePlaceMoney();
  // Country first, then its cities. A place being edited, a city or a country in view decide where it starts.
  const countries = useMemo(() => dialogCountries(ws.countries, ws.activeTripId, ws.isAll), [ws.countries, ws.activeTripId, ws.isAll]);
  const start0 = useMemo(
    () => initialLocation({ placeCityId: place?.city_id, cityId, tripCountryId, countries, cities: ws.cities, today: todayIso() }),
    // Read once when the dialog opens: later changes are the person's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [countryId, setCountryId] = useState(start0.countryId);
  const [countryError, setCountryError] = useState(false);
  const countryList = useMemo(() => {
    const inList = countries.some((c) => c.id === start0.countryId);
    const extra = !inList ? ws.countries.filter((c) => c.id === start0.countryId) : [];
    return [...countries, ...extra];
  }, [countries, ws.countries, start0.countryId]);

  const form = useForm<In, unknown, Out>({
    resolver: zodResolver(placeSchema),
    values: {
      name: place?.name ?? "",
      city_id: start0.cityId,
      category: (place?.category as Out["category"]) ?? "sight",
      status: place?.status === "visited" ? "visited" : "want",
      lat: place?.lat ?? null,
      lng: place?.lng ?? null,
      address: place?.address ?? "",
      url: place?.url ?? "",
      rating: place?.rating ?? null,
      cost_estimate: place?.cost_estimate ?? "",
      cost_currency: place?.cost_currency ?? "",
      opening_hours: place?.opening_hours ?? "",
      notes: place?.notes ?? "",
    },
  });
  const { register, handleSubmit, control, setValue, watch, formState } = form;
  const selectedCityId = watch("city_id");
  const lat = watch("lat");
  const lng = watch("lng");
  const name = watch("name");
  const address = watch("address");
  const hours = watch("opening_hours");
  const cost = watch("cost_estimate");
  const url = watch("url");
  const notes = watch("notes");
  const rating = watch("rating");
  const status = watch("status");
  const costCur = watch("cost_currency");
  const country = countryList.find((c) => c.id === countryId);
  const countryCities = useMemo(() => citiesOf(ws.cities, countryId), [ws.cities, countryId]);
  const city = countryCities.find((c) => c.id === selectedCityId);
  // Search and the pin map follow the city; with only a country they cover its cities.
  const points = useMemo(() => locationPoints(ws.cities, countryId, city ? selectedCityId : ""), [ws.cities, countryId, city, selectedCityId]);
  const near = useMemo(() => centroid(points), [points]);
  const { results, loading } = useGeocode(query, { near, country: country?.country_code ?? null, enabled: open && !place && Boolean(country) });
  const pinned = typeof lat === "number" && typeof lng === "number";

  // Adding only: a similar name already saved in this city is offered instead of a second copy.
  const saved = useCityPlaces(city ? selectedCityId : "", open && !place);
  const typed = useDeferredValue(name ?? "");
  const similar = useMemo(
    () => (place ? [] : similarPlaces({ name: typed, city_id: selectedCityId, lat: pinned ? lat : null, lng: pinned ? lng : null }, saved).slice(0, 3)),
    [place, typed, selectedCityId, saved, pinned, lat, lng],
  );

  const openExisting = (id: string) => {
    onOpenChange(false);
    // On the Places page its filters stay as they are; anywhere else the place opens on a plain Places page.
    const params = new URLSearchParams(pathname === "/places" ? window.location.search : "");
    params.set("open", id);
    router.push(`/places?${params}`, { scroll: false });
  };

  const markers = useMemo(
    () => (pinned ? [{ id: "pin", lat: lat as number, lng: lng as number, label: name || "New place", color: "var(--accent)", glyph: "●" }] : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lat, lng],
  );

  const pickCountry = (id: string) => {
    setCountryId(id);
    setCountryError(false);
    setValue("city_id", cityAfterCountryChange(selectedCityId, id, ws.cities), { shouldValidate: formState.isSubmitted });
  };

  const submit = handleSubmit((values) =>
    start(async () => {
      const res = place ? await updatePlace(place.id, values) : await createPlace(values);
      if (!res.ok) return void toast.error(res.error);
      toast.success(place ? "Place updated" : "Place added");
      if (res.data?.needsMigration) toast.warning(MIGRATION_PLANNING_NOTE);
      if (res.data?.dayError) toast.error(res.data.dayError);
      const newId = !place ? (res.data as { id?: string } | undefined)?.id : undefined;
      if (newId) {
        autoCover("place", [newId]);
        onSaved?.(newId);
      }
      setQuery("");
      onOpenChange(false);
    }),
  );
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (!countryId) setCountryError(true);
    return submit(e);
  };

  const locationSummary = [filled(address) ? String(address) : "No address", pinned ? "Pinned" : "No pin"].join(" · ");
  const visitSummary =
    [status === "visited" && rating ? `★ ${rating}` : null, filled(hours) ? "Hours" : null, filled(cost) ? "Cost" : null, filled(url) ? "Link" : null, filled(notes) ? "Notes" : null].filter(Boolean).join(" · ") ||
    "Rating, opening hours, cost, link and notes";
  const errors = formState.errors;
  const liveAmount = Number(String(cost ?? "").replace(",", "."));
  const livePart = filled(cost) && Number.isFinite(liveAmount) ? money.parts({ cost_estimate: liveAmount, cost_currency: costCur || null, country_code: city?.country_code ?? null }) : null;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={place ? "Edit place" : "Add a place"}
      description={place ? undefined : "Search for it, drop a pin, or just type a name."}
      className="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <SubmitButton form="place-form" pending={pending} disabled={!ws.cities.length}>
            {place ? "Save changes" : similar.length ? "Add anyway" : "Add place"}
          </SubmitButton>
        </>
      }
    >
      {!ws.cities.length ? (
        <p className="rounded-xl bg-surface-2 p-4 text-sm text-muted">Places belong to a city. Add a city first, then come back.</p>
      ) : (
        <form id="place-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2" data-testid="place-form">
          {!place && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={city ? `Search in ${city.name}…` : country ? `Search in ${country.name}…` : "Search places"} className="pl-9" aria-label="Search places" autoFocus />
              {loading && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
              {results.length > 0 && query && (
                <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl">
                  {results.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-ink/5 dark:hover:bg-white/5"
                        onClick={() => {
                          setValue("name", r.name, { shouldValidate: true });
                          setValue("address", r.address ?? r.label);
                          setValue("lat", r.lat);
                          setValue("lng", r.lng);
                          setQuery("");
                        }}
                      >
                        <MapPin className="mt-0.5 size-4 shrink-0 text-accent" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{r.name}</span>
                          <span className="block truncate text-xs text-muted">{r.label}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <Field label="Name" htmlFor="place-name" error={errors.name?.message}>
            <Input id="place-name" placeholder="Place name" {...register("name")} />
          </Field>
          {similar.length > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-planned/40 bg-planned-soft p-3" role="status" data-testid="similar-places">
              <p className="flex items-center gap-2 text-sm font-medium">
                <CopyCheck className="size-4 shrink-0 text-ink" /> Possible duplicate in {city?.name ?? "this city"}
              </p>
              <ul className="flex flex-col gap-1.5">
                {similar.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface/70 px-2.5 py-2">
                    <span className="min-w-0 text-sm">
                      <span className="font-medium">{p.name}</span>
                      <span className="text-muted">
                        {" · "}
                        {PLACE_STATUS_META[p.status as PlaceStatus]?.label ?? p.status}
                        {p.address ? ` · ${p.address}` : ""}
                      </span>
                    </span>
                    <Button type="button" size="sm" variant="secondary" onClick={() => openExisting(p.id)}>
                      Use existing place
                    </Button>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">Or keep going to save it as a separate place.</p>
            </div>
          )}
          <Field label="Country" htmlFor="place-country" error={countryError && !countryId ? "Choose a country" : undefined}>
            <Combobox
              id="place-country"
              value={countryId}
              onChange={pickCountry}
              invalid={countryError && !countryId}
              options={countryList.map((c) => ({ value: c.id, label: c.name, prefix: c.flag }))}
              placeholder="Choose a country"
              searchPlaceholder="Search countries"
              emptyText="No country matches."
            />
          </Field>
          <Field label="City" htmlFor="place-city" error={errors.city_id ? "Choose a city" : undefined}>
            <Controller
              control={control}
              name="city_id"
              render={({ field }) => (
                <Combobox
                  id="place-city"
                  value={field.value ?? ""}
                  onChange={field.onChange}
                  disabled={!countryId}
                  invalid={Boolean(errors.city_id)}
                  options={countryCities.map((c) => ({ value: c.id, label: c.name }))}
                  placeholder={countryId ? "Choose a city" : "Choose a country first"}
                  searchPlaceholder="Search cities"
                  emptyText="No city matches."
                />
              )}
            />
          </Field>
          <Field label="Category">
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <ChoiceChips
                  name="Category"
                  value={field.value}
                  onChange={field.onChange}
                  options={PLACE_CATEGORIES.map((c) => ({ value: c, label: PLACE_CATEGORY_META[c].label, icon: PLACE_CATEGORY_META[c].icon, color: PLACE_CATEGORY_META[c].color }))}
                />
              )}
            />
          </Field>
          <Field label="Status" hint={place?.status === "planned" ? "Planned automatically: it is on a day of your itinerary." : "Planned is set automatically when it goes on a day."}>
            <Controller
              control={control}
              name="status"
              render={({ field }) => <ChoiceChips name="Status" value={field.value} onChange={field.onChange} options={PICKABLE_STATUSES.map((s) => ({ value: s, label: PLACE_STATUS_META[s].label }))} />}
            />
          </Field>

          <FormSection title="Location" summary={locationSummary} icon={MapPin} defaultOpen={Boolean(place)} forceOpen={Boolean(errors.address || errors.lat || errors.lng)}>
            <Field label="Address" htmlFor="place-address" error={errors.address?.message}>
              <Input id="place-address" {...register("address")} />
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between gap-2 text-[13px] font-medium">
                Pin
                {pinned ? (
                  <span className="num flex items-center gap-2 text-xs font-normal text-muted">
                    {(lat as number).toFixed(4)}, {(lng as number).toFixed(4)}
                    <button
                      type="button"
                      className="text-accent"
                      onClick={() => {
                        setValue("lat", null);
                        setValue("lng", null);
                      }}
                    >
                      Remove pin
                    </button>
                  </span>
                ) : (
                  <span className="text-xs font-normal text-muted">No pin yet</span>
                )}
              </span>
              <MapView
                allowEmpty
                hidePoi
                className="h-52 rounded-xl"
                markers={markers}
                center={markers[0] ? [markers[0].lat, markers[0].lng] : near ? [near.lat, near.lng] : undefined}
                frame={points}
                zoom={13}
                onMapClick={(la, ln) => {
                  setValue("lat", Number(la.toFixed(6)));
                  setValue("lng", Number(ln.toFixed(6)));
                }}
              />
              <span className="text-xs text-muted">Tap the map to set the exact spot.</span>
            </div>
          </FormSection>

          <FormSection title="Visit details" summary={visitSummary} icon={NotebookPen} defaultOpen={Boolean(place) || openSection === "visit"} forceOpen={Boolean(errors.url || errors.cost_estimate || errors.rating || errors.opening_hours || errors.notes)}>
            {status === "visited" && <Field label="Rating">
              <Controller
                control={control}
                name="rating"
                render={({ field }) => (
                  <div className="flex gap-1" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={field.value === n}
                        aria-label={`${n} star${n > 1 ? "s" : ""}`}
                        onClick={() => field.onChange(field.value === n ? null : n)}
                        className="grid size-9 place-items-center rounded-lg hover:bg-ink/5"
                      >
                        <Star className={cn("size-5", Number(field.value ?? 0) >= n ? "fill-planned text-planned" : "text-border")} />
                      </button>
                    ))}
                  </div>
                )}
              />
            </Field>}
            <Field label="Opening hours" htmlFor="place-hours" error={errors.opening_hours?.message}>
              <Input id="place-hours" placeholder="09:00–17:00, closed Mon" {...register("opening_hours")} />
            </Field>
            <div className="grid grid-cols-[1fr_120px] gap-3">
              <Field label="Cost estimate" htmlFor="place-cost" error={errors.cost_estimate?.message}>
                <Input id="place-cost" inputMode="decimal" placeholder="Amount" {...register("cost_estimate")} />
              </Field>
              <Field label="Currency" htmlFor="place-cur">
                <NativeSelect id="place-cur" {...register("cost_currency")}>
                  <option value="">{primaryCurrency(city?.country_code) ?? "—"}</option>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            {livePart && (
              <p className="-mt-2 text-xs text-muted" data-testid="live-base" aria-live="polite">
                <CostText parts={livePart} />
              </p>
            )}
            <Field label="Link" htmlFor="place-url" error={errors.url?.message}>
              <Input id="place-url" type="url" placeholder="https://" {...register("url")} />
            </Field>
            <Field label="Notes" htmlFor="place-notes" error={errors.notes?.message}>
              <Textarea id="place-notes" {...register("notes")} />
            </Field>
          </FormSection>
        </form>
      )}
    </ResponsiveDialog>
  );
}
