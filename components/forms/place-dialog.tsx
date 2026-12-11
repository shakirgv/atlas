"use client";
import { useTranslations } from "next-intl";
import type React from "react";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CopyCheck, Heart, Loader2, MapPin, NotebookPen, Search, Star, Ticket } from "lucide-react";
import { toast } from "sonner";
import { createPlace, createTicketBooking, loadCityDays, loadCityPlaces, updatePlace } from "@/actions/places";
import { saveLocalAddress } from "@/actions/safety";
import { placeSchema, type z } from "@/lib/validation";
import { mapPoiCategory } from "@/lib/poi";
import { DURATION_PRESETS, defaultVisitMinutes, formatDuration } from "@/lib/place-visit";
import { fmtDate } from "@/lib/dates";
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
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { RichTextEditor } from "@/components/common/rich-text-editor";
import { Combobox } from "@/components/ui/combobox";
import { Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { MapView } from "@/components/map/map";
import { useWorkspace } from "@/components/shell/workspace";
import { ChoiceChips, FormSection, SubmitButton } from "./form-bits";

type In = z.input<typeof placeSchema>;
type Out = z.output<typeof placeSchema>;
type Saved = { id: string; name: string; city_id: string; lat: number | null; lng: number | null; status: string; address: string | null };


/** The category a search result carries, in our words. */
const categoryLabel = (r: { categories?: string[]; kind: string | null }) => {
  const c = mapPoiCategory([...(r.categories ?? []), r.kind]);
  return c ? PLACE_CATEGORY_META[c].label : null;
};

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
  const t = useTranslations();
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
      must_see: place?.must_see ?? false,
      visit_minutes: place?.visit_minutes ?? (place ? null : defaultVisitMinutes("sight")),
      ticket_needed: place?.ticket_needed ?? false,
      ticket_price: place?.ticket_price ?? "",
      ticket_booked: place?.ticket_booked ?? false,
      ticket_url: place?.ticket_url ?? "",
      phone: place?.phone ?? "",
      source: place?.source ?? "",
      add_to_day: "",
      add_time: "",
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
  const visitMinutes = watch("visit_minutes");
  const ticketNeeded = watch("ticket_needed");
  const ticketBooked = watch("ticket_booked");
  const addToDay = watch("add_to_day");
  const mustSee = watch("must_see");
  const costCur = watch("cost_currency");
  const country = countryList.find((c) => c.id === countryId);
  const countryCities = useMemo(() => citiesOf(ws.cities, countryId), [ws.cities, countryId]);
  const city = countryCities.find((c) => c.id === selectedCityId);
  // Search and the pin map follow the city; with only a country they cover its cities.
  const points = useMemo(() => locationPoints(ws.cities, countryId, city ? selectedCityId : ""), [ws.cities, countryId, city, selectedCityId]);
  const near = useMemo(() => centroid(points), [points]);
  const { results, loading } = useGeocode(query, { near, country: country?.country_code ?? null, enabled: open && !place && Boolean(country), poi: true });
  const pinned = typeof lat === "number" && typeof lng === "number";

  // Adding only: a similar name already saved in this city is offered instead of a second copy.
  const saved = useCityPlaces(city ? selectedCityId : "", open && !place);
  const typed = useDeferredValue(name ?? "");
  const similar = useMemo(
    () => (place ? [] : similarPlaces({ name: typed, city_id: selectedCityId, lat: pinned ? lat : null, lng: pinned ? lng : null }, saved).slice(0, 3)),
    [place, typed, selectedCityId, saved, pinned, lat, lng],
  );

  const [dupDismissed, setDupDismissed] = useState(false);
  // Tied to the place being edited, so opening another place starts from its own values.
  const fresh = { for: place?.id ?? null, address: place?.local_address ?? "", translit: place?.local_translit ?? "" };
  const [localState, setLocalState] = useState(fresh);
  const local = localState.for === fresh.for ? localState : fresh;
  const setLocal = (v: { address: string; translit: string }) => setLocalState({ ...v, for: fresh.for });
  // Itinerary days in the chosen city, for "Add to day". Loaded once per city.
  const [daysByCity, setDaysByCity] = useState<Record<string, { id: string; day_number: number; date: string | null }[]>>({});
  useEffect(() => {
    if (!open || !city || !selectedCityId || daysByCity[selectedCityId]) return;
    let alive = true;
    void loadCityDays(selectedCityId).then((res) => {
      if (alive && res.ok) setDaysByCity((m) => ({ ...m, [selectedCityId]: res.data }));
    });
    return () => {
      alive = false;
    };
  }, [open, city, selectedCityId, daysByCity]);
  const cityDays = useMemo(() => daysByCity[selectedCityId] ?? [], [daysByCity, selectedCityId]);
  // A day from another city is no longer on offer.
  useEffect(() => {
    if (addToDay && cityDays.length && !cityDays.some((d) => d.id === addToDay)) setValue("add_to_day", "");
  }, [addToDay, cityDays, setValue]);
  const durationTouched = useRef(false);
  const pickCategory = (c: Out["category"]) => {
    setValue("category", c);
    if (!place && !durationTouched.current) setValue("visit_minutes", defaultVisitMinutes(c));
  };

  const openExisting = (id: string) => {
    onOpenChange(false);
    // On the Places page its filters stay as they are; anywhere else the place opens on a plain Places page.
    const params = new URLSearchParams(pathname === "/places" ? window.location.search : "");
    params.set("open", id);
    router.push(`/places?${params}`, { scroll: false });
  };

  const markers = useMemo(
    () => (pinned ? [{ id: "pin", lat: lat as number, lng: lng as number, label: name || t("places.form.newPlace"), color: "var(--accent)", glyph: "●" }] : []),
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
      // The local-language address (migration 030) is saved on its own, and only when it changed.
      const savedId = place?.id ?? (res.data as { id?: string } | undefined)?.id;
      if (savedId && (local.address.trim() !== (place?.local_address ?? "") || local.translit.trim() !== (place?.local_translit ?? ""))) {
        const r = await saveLocalAddress({ kind: "place", id: savedId, local: local.address, translit: local.translit || null });
        if (!r.ok) toast.error(r.error);
      }
      toast.success(place ? t("places.form.updated") : t("places.form.added"));
      if (res.data?.needsMigration) toast.warning(t("places.dialog.migrationPlanning", { file: "supabase/migrations/020_place_planning.sql" }));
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
  const [bookingPending, startBooking] = useTransition();
  const makeBooking = () =>
    startBooking(async () => {
      if (!place) return;
      const res = await createTicketBooking(place.id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.data.created ? t("places.dialog.bookingCreated") : t("places.dialog.alreadyBooked"), { action: { label: t("countries.editDialog.openBooking"), onClick: () => router.push("/bookings") } });
    });
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (!countryId) setCountryError(true);
    return submit(e);
  };

  const locationSummary = [filled(address) ? String(address) : t("places.dialog.noAddress"), pinned ? t("places.dialog.pinned") : t("places.dialog.noPin")].join(" · ");
  const visitSummary =
    [status === "visited" && rating ? `★ ${rating}` : null, visitMinutes ? formatDuration(Number(visitMinutes)) : null, filled(hours) ? t("places.dialog.summaryHours") : null, filled(cost) ? t("places.dialog.summaryCost") : null, filled(url) ? t("places.dialog.summaryLink") : null, filled(notes) ? t("places.dialog.summaryNotes") : null].filter(Boolean).join(" · ") ||
    t("places.dialog.visitSummaryEmpty");
  const errors = formState.errors;
  const liveAmount = Number(String(cost ?? "").replace(",", "."));
  const livePart = filled(cost) && Number.isFinite(liveAmount) ? money.parts({ cost_estimate: liveAmount, cost_currency: costCur || null, country_code: city?.country_code ?? null }) : null;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={place ? t("places.form.editTitle") : t("common.addAPlace")}
      description={place ? undefined : t("places.form.description")}
      className="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <SubmitButton form="place-form" pending={pending} disabled={!ws.cities.length}>
            {place ? t("common.saveChanges") : similar.length ? t("places.form.addAnyway") : t("common.addPlace")}
          </SubmitButton>
        </>
      }
    >
      {!ws.cities.length ? (
        <p className="rounded-xl bg-surface-2 p-4 text-sm text-muted">{t("places.form.needCity")}</p>
      ) : (
        <form id="place-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2" data-testid="place-form">
          {!place && (
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={city ? t("places.form.searchIn", { city: city.name }) : country ? t("places.form.searchIn", { city: country.name }) : t("common.searchPlaces")} className="ps-9" aria-label={t("common.searchPlaces")} autoFocus />
              {loading && <Loader2 className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
              {results.length > 0 && query && (
                <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl">
                  {results.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-start hover:bg-ink/5 dark:hover:bg-white/5"
                        onClick={() => {
                          const cat = mapPoiCategory([...(r.categories ?? []), r.kind]);
                          setValue("name", r.name, { shouldValidate: true });
                          setValue("address", r.address ?? r.label);
                          setValue("lat", r.lat);
                          setValue("lng", r.lng);
                          if (cat) pickCategory(cat);
                          if (r.hours) setValue("opening_hours", r.hours);
                          if (r.url) setValue("url", r.url);
                          if (r.phone) setValue("phone", r.phone);
                          setDupDismissed(false);
                          setQuery("");
                        }}
                      >
                        <MapPin className="mt-0.5 size-4 shrink-0 text-accent" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{r.name}</span>
                          <span className="block truncate text-xs text-muted">
                            {[categoryLabel(r), r.address ?? r.label].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <Field label={t("common.name")} htmlFor="place-name" error={errors.name?.message}>
            <Input id="place-name" placeholder={t("places.form.namePlaceholder")} {...register("name")} />
          </Field>
          {similar.length > 0 && !dupDismissed && (
            <div className="flex flex-col gap-2 rounded-xl border border-planned/40 bg-planned-soft p-3" role="status" data-testid="similar-places">
              <ul className="flex flex-col gap-1.5">
                {similar.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-sm">
                      <CopyCheck className="size-4 shrink-0" />
                      <span className="min-w-0">
                        {t("places.dialog.dupLooksLike", { name: p.name })}
                        <span className="text-muted">
                          {" · "}
                          {PLACE_STATUS_META[p.status as PlaceStatus]?.label ?? p.status}
                        </span>
                      </span>
                    </span>
                    <span className="flex gap-1.5">
                      <Button type="button" size="sm" variant="secondary" onClick={() => openExisting(p.id)}>
                        {t("places.dialog.openIt")}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setDupDismissed(true)}>
                        {t("places.form.addAnyway")}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Field label={t("common.country")} htmlFor="place-country" error={countryError && !countryId ? t("places.form.chooseCountry") : undefined}>
            <Combobox
              id="place-country"
              value={countryId}
              onChange={pickCountry}
              invalid={countryError && !countryId}
              options={countryList.map((c) => ({ value: c.id, label: c.name, prefix: c.flag }))}
              placeholder={t("places.form.chooseCountry")}
              searchPlaceholder={t("common.searchCountries")}
              emptyText={t("trips.countriesSection.noMatch")}
            />
          </Field>
          <Field label={t("common.city")} htmlFor="place-city" error={errors.city_id ? t("places.form.chooseCity") : undefined}>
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
                  placeholder={countryId ? t("places.form.chooseCity") : t("places.form.chooseCountryFirst")}
                  searchPlaceholder={t("common.searchCities")}
                  emptyText={t("places.form.noCityMatch")}
                />
              )}
            />
          </Field>
          <Field label={t("common.category")}>
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <ChoiceChips
                  name="Category"
                  value={field.value}
                  onChange={(v) => pickCategory(v as Out["category"])}
                  options={PLACE_CATEGORIES.map((c) => ({ value: c, label: PLACE_CATEGORY_META[c].label, icon: PLACE_CATEGORY_META[c].icon, color: PLACE_CATEGORY_META[c].color }))}
                />
              )}
            />
          </Field>
          <Field label={t("common.status")} hint={place?.status === "planned" ? t("places.dialog.statusPlannedAuto") : t("places.dialog.statusPlannedHint")}>
            <Controller
              control={control}
              name="status"
              render={({ field }) => <ChoiceChips name="Status" value={field.value} onChange={field.onChange} options={PICKABLE_STATUSES.map((s) => ({ value: s, label: PLACE_STATUS_META[s].label }))} />}
            />
          </Field>
          {city && (
            <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2" data-testid="add-to-day">
              <Field label={t("cities.places.addToDay")} htmlFor="place-day" hint={cityDays.length ? undefined : t("places.dialog.noDays", { city: city.name })}>
                <NativeSelect id="place-day" {...register("add_to_day")}>
                  <option value="">{t("places.dialog.notYet")}</option>
                  {cityDays.map((d) => (
                    <option key={d.id} value={d.id}>
                      {t("trips.countdown.day", { day: d.day_number })}
                      {d.date ? ` · ${fmtDate(d.date, "EEE d MMM")}` : ""}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label={t("common.time")} htmlFor="place-time">
                <Input id="place-time" type="time" disabled={!addToDay} {...register("add_time")} />
              </Field>
            </div>
          )}

          <FormSection title={t("common.location")} summary={locationSummary} icon={MapPin} defaultOpen={Boolean(place)} forceOpen={Boolean(errors.address || errors.lat || errors.lng)}>
            <Field label={t("common.address")} htmlFor="place-address" error={errors.address?.message}>
              <Input id="place-address" {...register("address")} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("places.dialog.localAddress")} htmlFor="place-local-address" hint={t("places.dialog.localAddressHint")}>
                <Input id="place-local-address" value={local.address} onChange={(e) => setLocal({ ...local, address: e.target.value })} />
              </Field>
              <Field label={t("places.dialog.transliteration")} htmlFor="place-local-translit">
                <Input id="place-local-translit" value={local.translit} onChange={(e) => setLocal({ ...local, translit: e.target.value })} />
              </Field>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between gap-2 text-[13px] font-medium">
                {t("places.form.pin")}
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
                      {t("places.form.removePin")}
                    </button>
                  </span>
                ) : (
                  <span className="text-xs font-normal text-muted">{t("places.form.noPin")}</span>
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
              <span className="text-xs text-muted">{t("places.form.tapMap")}</span>
            </div>
          </FormSection>

          <FormSection title={t("places.form.visitDetails")} summary={visitSummary} icon={NotebookPen} defaultOpen={Boolean(place) || openSection === "visit"} forceOpen={Boolean(errors.url || errors.cost_estimate || errors.rating || errors.opening_hours || errors.notes)}>
            {status === "visited" && <Field label={t("common.rating")}>
              <Controller
                control={control}
                name="rating"
                render={({ field }) => (
                  <div className="flex gap-1" role="radiogroup" aria-label={t("common.rating")}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={field.value === n}
                        aria-label={t("common.starsLabel", { count: n })}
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
            <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-[13px] font-medium">
              <span className="flex items-center gap-2">
                <Heart className={cn("size-4", mustSee ? "fill-accent text-accent" : "text-muted")} /> {t("places.dialog.mustSee")}
              </span>
              <Switch checked={Boolean(mustSee)} onCheckedChange={(v) => setValue("must_see", v, { shouldDirty: true })} aria-label={t("places.dialog.mustSee")} />
            </label>
            <Field label={t("places.drawer.visitTime")}>
              <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t("places.drawer.visitTime")}>
                {DURATION_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={Number(visitMinutes) === m}
                    onClick={() => {
                      durationTouched.current = true;
                      setValue("visit_minutes", Number(visitMinutes) === m ? null : m, { shouldDirty: true });
                    }}
                    className={cn("h-8 rounded-full border px-3 text-[13px] font-medium", Number(visitMinutes) === m ? "border-ink bg-ink text-bg" : "border-border text-ink/80 hover:border-ink/30")}
                  >
                    {formatDuration(m)}
                  </button>
                ))}
                <span className="flex items-center gap-1.5">
                  <Input
                    inputMode="numeric"
                    aria-label={t("places.dialog.customMinutes")}
                    placeholder={t("places.dialog.custom")}
                    className="h-8 w-24"
                    value={visitMinutes != null && !(DURATION_PRESETS as readonly number[]).includes(Number(visitMinutes)) ? String(visitMinutes) : ""}
                    onChange={(e) => {
                      durationTouched.current = true;
                      setValue("visit_minutes", e.target.value.trim() ? e.target.value.replace(/\D/g, "") : null, { shouldDirty: true, shouldValidate: true });
                    }}
                  />
                  <span className="text-xs text-muted">{t("places.dialog.minutesUnit")}</span>
                </span>
              </div>
              {errors.visit_minutes?.message && <p className="text-xs text-danger">{String(errors.visit_minutes.message)}</p>}
            </Field>
            <Field label={t("places.drawer.openingHours")} htmlFor="place-hours" error={errors.opening_hours?.message}>
              <Input id="place-hours" placeholder={t("places.drawer.openingHours")} {...register("opening_hours")} />
            </Field>
            <div className="grid grid-cols-[1fr_120px] gap-3">
              <Field label={t("places.form.costEstimate")} htmlFor="place-cost" error={errors.cost_estimate?.message}>
                <Input id="place-cost" inputMode="decimal" placeholder={t("common.amount")} {...register("cost_estimate")} />
              </Field>
              <Field label={t("common.currency")} htmlFor="place-cur">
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
            <Field label={t("common.link")} htmlFor="place-url" error={errors.url?.message}>
              <Input id="place-url" type="url" placeholder="https://" {...register("url")} />
            </Field>
            <Field label={t("common.phone")} htmlFor="place-phone" error={errors.phone?.message}>
              <Input id="place-phone" type="tel" {...register("phone")} />
            </Field>
            <div className="flex flex-col gap-3 rounded-xl border border-border p-3" data-testid="ticket-block">
              <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-[13px] font-medium">
                <span className="flex items-center gap-2">
                  <Ticket className="size-4 text-accent" /> {t("places.dialog.ticketNeeded")}
                </span>
                <Switch checked={Boolean(ticketNeeded)} onCheckedChange={(v) => setValue("ticket_needed", v, { shouldDirty: true })} aria-label={t("places.dialog.ticketNeeded")} />
              </label>
              {ticketNeeded && (
                <>
                  <Field label={t("places.dialog.ticketPrice")} htmlFor="place-ticket-price" error={errors.ticket_price?.message}>
                    <Input id="place-ticket-price" inputMode="decimal" placeholder={t("common.amount")} {...register("ticket_price")} />
                  </Field>
                  <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-[13px] font-medium">
                    {t("enums.bookingStatus.booked")}
                    <Switch checked={Boolean(ticketBooked)} onCheckedChange={(v) => setValue("ticket_booked", v, { shouldDirty: true })} aria-label={t("enums.bookingStatus.booked")} />
                  </label>
                  <Field label={t("places.dialog.bookingLink")} htmlFor="place-ticket-url" error={errors.ticket_url?.message}>
                    <Input id="place-ticket-url" type="url" placeholder="https://" {...register("ticket_url")} />
                  </Field>
                  {ticketBooked && place && !place.ticket_booking_id && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="sm" variant="secondary" disabled={formState.isDirty || bookingPending} onClick={makeBooking}>
                        {bookingPending && <Loader2 className="animate-spin" />} {t("countries.editDialog.createBooking")}
                      </Button>
                      <span className="text-xs text-muted">{formState.isDirty ? t("places.dialog.saveFirst") : t("places.dialog.bookingHint")}</span>
                    </div>
                  )}
                  {place?.ticket_booking_id && (
                    <a href="/bookings" className="text-[13px] font-medium text-accent">
                      {t("countries.editDialog.openBooking")}
                    </a>
                  )}
                </>
              )}
            </div>
            <Field label={t("common.notes")} htmlFor="place-notes" error={errors.notes?.message}>
              <Controller
                control={control}
                name="notes"
                render={({ field }) => (
                  <RichTextEditor
                    id="place-notes"
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    ariaLabel={t("common.notes")}
                    contentClassName="min-h-24 rounded-[10px] border border-border bg-surface px-3 py-2 text-sm focus:border-accent focus:ring-4 focus:ring-ring/30"
                  />
                )}
              />
            </Field>
          </FormSection>
        </form>
      )}
    </ResponsiveDialog>
  );
}
