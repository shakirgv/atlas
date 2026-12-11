"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { AlertTriangle, CalendarDays, FilePen, Lock, PenLine, Send, Sparkles, UtensilsCrossed, X } from "lucide-react";
import { createMemory, memoryLinkOptions, setMemoryPhotos, setPhotoDisplay, updateMemory } from "@/actions/memories";
import { savePhotos } from "@/actions/photos";
import { memorySchema, type z } from "@/lib/validation";
import type { MemoryVM } from "@/lib/data";
import { fmtDate, todayIso } from "@/lib/dates";
import { dayLabel, type LinkDay, type LinkPlace } from "@/lib/memory-links";
import { autofillFromPhotos, autoMemoryType, coverFirst, memoryConflicts, MEMORY_TYPE_HINT, MEMORY_TYPE_LABEL, photoSuggestion, type MemoryPatch } from "@/lib/memory-checks";
import { placeOnDate } from "@/lib/stay";
import { readPhotoExif, uploadPhotosIndexed, type UploadProgress } from "@/lib/upload";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboOption } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { Field, Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/common/rich-text-editor";
import { Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Tooltip } from "@/components/ui/tooltip";
import { PhotoDropzone, type PendingFile } from "@/components/upload/photo-dropzone";
import { MemoryPhotosEditor } from "@/components/memories/memory-photos-editor";
import { PhotoSuggestionNote } from "@/components/memories/photo-suggestion";
import { useDefaultTripId, useWorkspace } from "@/components/shell/workspace";
import { DatePicker } from "./date-picker";
import { TriedSheet } from "@/components/food/tried-sheet";
import { FormSection, SubmitButton } from "./form-bits";
import { MoodPicker } from "@/components/memories/mood-picker";
import { TripPhotoPicker, useTripPhotos } from "./trip-photo-picker";

type In = z.input<typeof memorySchema>;
type Out = z.output<typeof memorySchema>;
export type PlaceLite = LinkPlace;

/** Where a new memory starts: from a country or city page, the daily prompt, or the assistant. */
export type MemoryPreset = { tripCountryId?: string; cityId?: string; tripId?: string; date?: string; dayId?: string; title?: string; body?: string; photoIds?: string[] };

type Exif = { taken_at: string | null; lat: number | null; lng: number | null };
const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;
const NONE = "__none";
const OTHER = "__other";

/** A trip's places and itinerary days, fetched once per trip while the form is open. */
function useLinkOptions(tripId: string) {
  const [state, setState] = useState<{ tripId: string; places: LinkPlace[]; days: LinkDay[] }>({ tripId: "", places: [], days: [] });
  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    // Links are optional: if this fails, the form still works without them.
    memoryLinkOptions(tripId)
      .then((res) => {
        if (alive && res.ok) setState({ tripId, ...res.data });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tripId]);
  return state.tripId === tripId ? state : { places: [], days: [] };
}

/** A Combobox whose empty value is "—", so a link can be cleared. */
function Pick({ id, value, onChange, options, placeholder, label, disabled, allowNone = true }: { id: string; value: string; onChange: (v: string) => void; options: ComboOption[]; placeholder: string; label: string; disabled?: boolean; allowNone?: boolean }) {
  const t = useTranslations();
  const all = allowNone ? [{ value: NONE, label: "—" }, ...options] : options;
  return <Combobox id={id} value={value} onChange={(v) => onChange(v === NONE ? "" : v)} options={all} placeholder={placeholder} searchPlaceholder={t("memories.filter.searchNamed", { field: label.toLowerCase() })} emptyText={t("packing.details.nothingFound")} aria-label={label} disabled={disabled} searchAbove={6} />;
}

/** The trip's first and last day: its own dates, else its countries'. */
function tripRange(tripId: string, ws: ReturnType<typeof useWorkspace>) {
  const trip = ws.trips.find((t) => t.id === tripId);
  const own = ws.countries.filter((c) => c.trip_id === tripId);
  const start = trip?.start_date ?? own.map((c) => c.arrive_date).filter(Boolean).sort()[0] ?? null;
  const end = trip?.end_date ?? own.map((c) => c.depart_date).filter(Boolean).sort().at(-1) ?? null;
  return { start, end };
}

function MemoryForm({ memory, preset, onDone, onCancel, autoFocus }: { memory?: MemoryVM; preset?: MemoryPreset; onDone?: () => void; onCancel?: () => void; autoFocus?: boolean }) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const confirm = useConfirm();
  const formId = useId();
  const defaultTrip = useDefaultTripId();
  const [pending, start] = useTransition();
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [progress, setProgress] = useState<Record<number, UploadProgress>>({});
  const [tagInput, setTagInput] = useState("");
  const [exif, setExif] = useState<Record<string, Exif>>({});
  const [fileFlags, setFileFlags] = useState<Record<string, { date?: boolean; place?: boolean; ignored?: boolean }>>({});
  const [autofillDismissed, setAutofillDismissed] = useState(false);
  const [allPlaces, setAllPlaces] = useState(false);
  const [sectionOpen, setSectionOpen] = useState(false);
  /** "Add a dish you tried": the Food log's sheet, on this memory's day and city. */
  const [dishOpen, setDishOpen] = useState(false);

  const initial = useMemo<In>(() => {
    if (memory) {
      return {
        trip_id: memory.trip_id,
        trip_country_id: memory.trip_country_id ?? "",
        city_id: memory.city_id ?? "",
        place_id: memory.place_id ?? "",
        itinerary_day_id: memory.itinerary_day_id ?? "",
        date: memory.date,
        title: memory.title ?? "",
        body: memory.body ?? "",
        mood: memory.mood ?? "",
        tags: memory.tags,
        memory_type: (memory.memory_type as In["memory_type"]) ?? "",
        is_private: memory.is_private ?? false,
        exclude_from_recap: memory.exclude_from_recap ?? false,
        cover_photo_id: memory.cover_photo_id ?? "",
      };
    }
    const presetCity = preset?.cityId ? ws.cities.find((c) => c.id === preset.cityId) : undefined;
    const presetCountry = ws.countries.find((c) => c.id === (presetCity?.trip_country_id ?? preset?.tripCountryId));
    const tripId = presetCountry?.trip_id ?? preset?.tripId ?? defaultTrip ?? "";
    // Today, unless the trip is over: then its last day, so a memory written afterwards lands on the trip.
    const { end } = tripRange(tripId, ws);
    const today = todayIso();
    const date = preset?.date ?? (end && end < today && (preset?.tripId || presetCountry) ? end.slice(0, 10) : today);
    const auto = !presetCity && !presetCountry ? placeOnDate(date, tripId, ws.countries, ws.cities).best : null;
    return {
      trip_id: tripId,
      trip_country_id: presetCountry?.id ?? auto?.countryId ?? "",
      city_id: presetCity?.id ?? auto?.cityId ?? "",
      place_id: "",
      itinerary_day_id: preset?.dayId ?? "",
      date,
      title: preset?.title ?? "",
      body: preset?.body ?? "",
      mood: "",
      tags: [],
      memory_type: "",
      is_private: false,
      exclude_from_recap: false,
      cover_photo_id: "",
    };
  }, [memory, preset, ws, defaultTrip]);

  const form = useForm<In, unknown, Out>({ resolver: zodResolver(memorySchema), defaultValues: initial });
  const { register, handleSubmit, control, watch, setValue, reset, formState } = form;
  const tripId = watch("trip_id");
  const countryId = watch("trip_country_id") ?? "";
  const cityId = watch("city_id") ?? "";
  const placeId = watch("place_id") ?? "";
  const dayId = watch("itinerary_day_id") ?? "";
  const date = watch("date");
  const tags = watch("tags") ?? [];
  const memoryType = watch("memory_type") ?? "";
  const coverId = watch("cover_photo_id") ?? "";
  const body = watch("body") ?? "";

  // Photos borrowed from elsewhere on the trip. `picked` stays null until I change the selection.
  const library = useTripPhotos(tripId, memory?.id);
  const [picked, setPicked] = useState<string[] | null>(null);
  const attached = library.photos.filter((p) => p.attached).map((p) => p.id);
  const wanted = picked ?? [...attached, ...(preset?.photoIds ?? [])];
  const selected = library.photos.filter((p) => wanted.includes(p.id)).map((p) => p.id);
  const selectionChanged = selected.length !== attached.length || selected.some((id) => !attached.includes(id));
  const savedPhotos = useMemo(() => coverFirst(memory?.photos ?? [], memory?.cover_photo_id), [memory]);

  const { places, days } = useLinkOptions(tripId);
  const countries = ws.countries.filter((c) => c.trip_id === tripId);
  const tripCities = ws.cities.filter((c) => countries.some((x) => x.id === c.trip_country_id));
  const cities = countryId ? tripCities.filter((c) => c.trip_country_id === countryId) : tripCities;
  const cityName = (id: string | null | undefined) => ws.cities.find((c) => c.id === id)?.name ?? null;
  const flagOf = (tcId: string) => ws.countries.find((c) => c.id === tcId)?.flag ?? "";
  const city = ws.cities.find((c) => c.id === cityId) ?? null;
  const range = tripRange(tripId, ws);
  const onDate = useMemo(() => placeOnDate(date, tripId, ws.countries, ws.cities), [date, tripId, ws.countries, ws.cities]);
  const dayWhere = onDate.best ? (cityName(onDate.best.cityId) ?? ws.countries.find((c) => c.id === onDate.best!.countryId)?.name ?? "") : "";
  const dayNote = onDate.day ? (dayWhere ? tx("common.dayNumberWhere", { day: onDate.day, where: dayWhere }) : tx("common.dayNumber", { day: onDate.day })) : null;
  const autoType = date ? autoMemoryType(date, range.start, range.end) : "during";

  const set = (name: "trip_country_id" | "city_id" | "place_id" | "itinerary_day_id" | "date" | "cover_photo_id", value: string) => setValue(name, value, { shouldDirty: true });
  const placeIn = (pid: string, cid: string) => !pid || places.find((p) => p.id === pid)?.city_id === cid;

  const setCity = (id: string, opts: { keepDay?: boolean } = {}) => {
    set("city_id", id);
    const c = ws.cities.find((x) => x.id === id);
    if (c) set("trip_country_id", c.trip_country_id);
    if (!placeIn(placeId, id)) set("place_id", "");
    if (!opts.keepDay && c && date) {
      // On a travel day the other city's day may be the right one.
      const match = days.find((d) => d.date === date && d.city_id === id);
      if (match) set("itinerary_day_id", match.id);
    }
  };
  const pickCountry = (id: string) => {
    set("trip_country_id", id);
    if (cityId && ws.cities.find((c) => c.id === cityId)?.trip_country_id !== id) {
      set("city_id", "");
      set("place_id", "");
    }
    if (dayId && days.find((d) => d.id === dayId)?.trip_country_id !== id) set("itinerary_day_id", "");
  };
  const pickPlace = (id: string) => {
    if (id === OTHER) return setAllPlaces(true);
    const p = places.find((x) => x.id === id);
    if (p && p.city_id !== cityId) setCity(p.city_id);
    set("place_id", id);
  };
  // Date → day → city → country: a date inside the trip brings the day and the city of that date.
  const pickDate = (d: string) => {
    set("date", d);
    const where = placeOnDate(d, tripId, ws.countries, ws.cities);
    if (!where.best) {
      if (dayId && days.find((x) => x.id === dayId)?.date !== d) set("itinerary_day_id", "");
      return;
    }
    const keep = where.options.find((o) => o.cityId && o.cityId === cityId);
    const target = keep ?? where.best;
    if (target.cityId) setCity(target.cityId, { keepDay: true });
    else {
      set("trip_country_id", target.countryId);
      set("city_id", "");
      set("place_id", "");
    }
    const day = days.find((x) => x.date === d && x.city_id === target.cityId) ?? days.find((x) => x.date === d);
    set("itinerary_day_id", day?.id ?? "");
  };
  // A day sets its date and its city.
  const pickDay = (id: string) => {
    set("itinerary_day_id", id);
    const d = days.find((x) => x.id === id);
    if (!d) return;
    if (d.date) set("date", d.date);
    if (d.city_id) setCity(d.city_id, { keepDay: true });
    else if (d.trip_country_id !== countryId) pickCountry(d.trip_country_id);
  };

  const applyPatch = (patch: MemoryPatch | null) => {
    if (!patch) {
      set("itinerary_day_id", "");
      setSectionOpen(true);
      return;
    }
    if (patch.city_id !== undefined) setCity(patch.city_id ?? "", { keepDay: true });
    if (patch.trip_country_id) set("trip_country_id", patch.trip_country_id);
    if (patch.place_id !== undefined) set("place_id", patch.place_id ?? "");
    if (patch.itinerary_day_id !== undefined) set("itinerary_day_id", patch.itinerary_day_id ?? "");
    if (patch.date) set("date", patch.date);
  };

  const conflicts = useMemo(
    () => memoryConflicts({ id: memory?.id ?? "new", date, trip_country_id: countryId || null, city_id: cityId || null, place_id: placeId || null, itinerary_day_id: dayId || null }, { days, cities: tripCities, places }),
    [memory?.id, date, countryId, cityId, placeId, dayId, days, tripCities, places],
  );

  // EXIF of the photos being added, read in the browser before upload.
  useEffect(() => {
    let alive = true;
    for (const f of files) {
      const k = fileKey(f.file);
      if (exif[k]) continue;
      void readPhotoExif(f.file).then((e) => alive && setExif((s) => ({ ...s, [k]: e })));
    }
    return () => {
      alive = false;
    };
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new memory with nothing chosen yet: suggest date, city and place from the photos.
  const fresh = !memory && !formState.dirtyFields.date && !formState.dirtyFields.city_id && !formState.dirtyFields.place_id;
  const autofill = useMemo(() => {
    if (!fresh || autofillDismissed || !files.length) return null;
    const metas = files.map((f) => exif[fileKey(f.file)]).filter((e): e is Exif => Boolean(e));
    const a = autofillFromPhotos(metas, tripCities, places);
    const useful = (a.date && a.date !== date) || (a.city && a.city.id !== cityId) || (a.place && a.place.id !== placeId);
    return useful ? a : null;
  }, [fresh, autofillDismissed, files, exif, tripCities, places, date, cityId, placeId]);
  const applyAutofill = () => {
    if (!autofill) return;
    if (autofill.date) pickDate(autofill.date);
    if (autofill.city) setCity(autofill.city.id);
    if (autofill.place) set("place_id", autofill.place.id);
    setAutofillDismissed(true);
  };

  const fileNotes = autofill
    ? []
    : files.flatMap((f) => {
        const k = fileKey(f.file);
        const e = exif[k];
        if (!e || fileFlags[k]?.ignored) return [];
        const s = photoSuggestion(e, { date }, city);
        return s ? [{ f, k, s }] : [];
      });

  const addTag = () => {
    const t = tagInput.trim().replace(/^#/, "").toLowerCase();
    if (!t) return;
    if (!tags.includes(t)) setValue("tags", [...tags, t], { shouldDirty: true });
    setTagInput("");
  };

  const clear = () => {
    reset(initial);
    setFiles([]);
    setProgress({});
    setTagInput("");
    setExif({});
    setFileFlags({});
    setAutofillDismissed(false);
    setPicked(null);
  };

  const cancel = async () => {
    const dirty = formState.isDirty || files.length > 0 || tagInput.trim() !== "" || picked !== null;
    if (dirty && !(await confirm({ title: memory ? tx("memories.composer.discardChanges") : tx("memories.composer.discardMemory"), confirmLabel: tx("common.discard") }))) return;
    clear();
    onCancel?.();
  };

  // Set by "Save as draft" just before submitting; Enter and the main button publish.
  const asDraft = useRef(false);
  const wasDraft = memory?.is_draft === true;
  const onSubmit = handleSubmit((input) =>
    start(async () => {
      const draft = asDraft.current;
      asDraft.current = false;
      if (!input.title && !input.body && !files.length && !savedPhotos.length && !selected.length) return void toast.error(tx("memories.composer.writeSomething"));
      // A published memory isn't sent the flag at all, so it saves before migration 026 too.
      const values = draft || wasDraft ? { ...input, is_draft: draft } : input;
      const res = memory ? await updateMemory(memory.id, values) : await createMemory(values);
      if (!res.ok) return void toast.error(res.error);
      const id = res.data.id;
      if (res.data.warning) toast.warning(res.data.warning);
      if (files.length) {
        const metas = await uploadPhotosIndexed(ws.userId, "memory", id, files.map((f) => f.file), (i, p) => setProgress((s) => ({ ...s, [i]: p })));
        const done = metas.flatMap((m, i) => (m ? [{ m, k: fileKey(files[i]!.file) }] : []));
        if (done.length) {
          const saved = await savePhotos("memory", id, done.map((d) => d.m), { setCover: false });
          if (!saved.ok) toast.error(saved.error);
          else {
            // "Use date" / "Use place" chosen before the photo was saved.
            await Promise.all(
              saved.data.ids.flatMap((pid, i) => {
                const f = fileFlags[done[i]!.k];
                return f?.date || f?.place ? [setPhotoDisplay(pid, { use_own_date: f.date || undefined, use_own_place: f.place || undefined })] : [];
              }),
            );
          }
        }
        if (done.length < files.length) toast.error(tr("memories.composer.photosFailed", { count: files.length - done.length }));
      }
      if (library.ready && selectionChanged) {
        const linked = await setMemoryPhotos(id, selected);
        if (!linked.ok) toast.error(linked.error);
      }
      toast.success(draft ? tx("memories.composer.draftSaved") : wasDraft ? tx("memories.composer.published") : memory ? tx("memories.composer.updated") : tx("memories.composer.saved"));
      if (!memory) reset({ ...initial, trip_id: values.trip_id });
      setFiles([]);
      setProgress({});
      setExif({});
      setFileFlags({});
      setPicked(null);
      onDone?.();
    }),
  );

  // The folded section says what it holds, starting with the date.
  const summary = [date ? fmtDate(date, "EEE, d MMM yyyy") : tx("memories.composer.noDate"), dayNote, places.find((p) => p.id === placeId)?.name ?? cityName(cityId), tags.length ? tags.map((t) => `#${t}`).join(" ") : null].filter(Boolean).join(" · ");
  const placeChoices = places.filter((p) => (allPlaces || !cityId ? true : p.city_id === cityId));
  const dayChoices = days.filter((d) => (countryId ? d.trip_country_id === countryId : true));
  const travelOptions = onDate.options.length > 1 ? onDate.options.filter((o) => o.cityId) : [];

  return (
    <div className="flex flex-col gap-3">
      <form id={formId} onSubmit={onSubmit} className="contents">
        <Input placeholder={tx("common.titleOptional")} aria-label={tx("common.title")} autoFocus={autoFocus} {...register("title")} className="border-transparent bg-transparent px-0 font-display text-xl font-semibold shadow-none focus-visible:ring-0 max-md:text-xl" />
        <Controller
          control={control}
          name="body"
          render={({ field }) => (
            <RichTextEditor value={field.value ?? ""} onChange={field.onChange} onBlur={field.onBlur} ariaLabel={tx("memories.composer.text")} placeholder={tx("memories.composer.textPlaceholder")} contentClassName={memory || body ? "min-h-36" : "min-h-20"} />
          )}
        />
      </form>
      {savedPhotos.length > 0 && <MemoryPhotosEditor photos={savedPhotos} coverId={coverId} onCover={(id) => set("cover_photo_id", id)} date={date} city={city} disabled={pending} />}
      <PhotoDropzone files={files} onChange={setFiles} progress={progress} disabled={pending} compact />
      {autofill && <AutofillNote autofill={autofill} onApply={applyAutofill} onIgnore={() => setAutofillDismissed(true)} />}
      {fileNotes.map(({ f, k, s }) => (
        <PhotoSuggestionNote
          key={k}
          suggestion={s}
          thumb={f.preview}
          usedDate={fileFlags[k]?.date}
          usedPlace={fileFlags[k]?.place}
          onUseDate={() => setFileFlags((x) => ({ ...x, [k]: { ...x[k], date: !x[k]?.date } }))}
          onUsePlace={() => setFileFlags((x) => ({ ...x, [k]: { ...x[k], place: !x[k]?.place } }))}
          onIgnore={() => setFileFlags((x) => ({ ...x, [k]: { ...x[k], ignored: true } }))}
        />
      ))}
      <TripPhotoPicker library={library} selected={selected} onChange={setPicked} disabled={pending} defaultOpen={Boolean(preset?.photoIds?.length) || attached.length > 0} />
      <Controller
        control={control}
        name="mood"
        render={({ field }) => <MoodPicker value={field.value ?? ""} onChange={field.onChange} />}
      />
      {conflicts.length > 0 && (
        <div className="flex flex-col gap-1.5" role="alert">
          {conflicts.map((c) => (
            <div key={c.kind} className="flex flex-wrap items-center gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm">
              <AlertTriangle className="size-4 shrink-0 text-[#b57a14] dark:text-planned" />
              <span className="min-w-0 flex-1">{c.message}</span>
              {c.fixes.map((f) => (
                <Button key={f.label} size="sm" variant="secondary" className="h-7 px-2.5" onClick={() => applyPatch("patch" in f ? f.patch : null)}>
                  {f.label}
                </Button>
              ))}
            </div>
          ))}
        </div>
      )}
      <FormSection title={tx("memories.composer.datePlaceTags")} summary={summary} icon={CalendarDays} forceOpen={Boolean(formState.errors.date) || sectionOpen}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ws.trips.length > 1 && (
            <Field label={tx("common.trip")} htmlFor="mem-trip">
              <Pick
                id="mem-trip"
                label={tx("common.trip")}
                allowNone={false}
                value={tripId}
                placeholder={tx("common.pickTrip")}
                options={ws.trips.map((t) => ({ value: t.id, label: t.title }))}
                onChange={(v) => {
                  setValue("trip_id", v, { shouldDirty: true });
                  for (const k of ["trip_country_id", "city_id", "place_id", "itinerary_day_id"] as const) set(k, "");
                  setAllPlaces(false);
                }}
              />
            </Field>
          )}
          <Field label={tx("common.date")} htmlFor="mem-date" error={formState.errors.date?.message}>
            <DatePicker id="mem-date" value={date} onChange={pickDate} note={dayNote} aria-label={tx("common.date")} />
          </Field>
          <Field label={tx("memories.composer.dayOptional")} htmlFor="mem-day" hint={dayChoices.length ? undefined : tx("memories.composer.noDays")}>
            <Pick
              id="mem-day"
              label={tx("assistant.suggestions.dayLabel")}
              value={dayId}
              onChange={pickDay}
              placeholder="—"
              disabled={!dayChoices.length && !dayId}
              options={dayChoices.map((d) => ({ value: d.id, label: `${countryId ? "" : `${flagOf(d.trip_country_id)} `}${dayLabel(d, cityName(d.city_id))}` }))}
            />
          </Field>
          <Field label={tx("common.city")} htmlFor="mem-city">
            <Pick id="mem-city" label={tx("common.city")} value={cityId} onChange={(v) => (v ? setCity(v) : (set("city_id", ""), set("place_id", "")))} placeholder="—" options={cities.map((c) => ({ value: c.id, label: c.name, prefix: countryId ? undefined : flagOf(c.trip_country_id) }))} />
            {travelOptions.length > 1 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label={tx("cities.detail.travelDay")}>
                <span className="text-xs text-muted">{tx("budget.expenseForm.travelDay")}</span>
                {travelOptions.map((o) => (
                  <button
                    key={o.cityId}
                    type="button"
                    onClick={() => setCity(o.cityId!)}
                    aria-pressed={cityId === o.cityId}
                    className={cn("inline-flex h-7 items-center rounded-full px-2.5 text-xs font-medium", cityId === o.cityId ? "bg-ink text-bg" : "bg-surface-2 ring-1 ring-border")}
                  >
                    {cityName(o.cityId)}
                  </button>
                ))}
              </div>
            )}
          </Field>
          <Field label={tx("common.country")} htmlFor="mem-country">
            <Pick id="mem-country" label={tx("common.country")} value={countryId} onChange={pickCountry} placeholder="—" options={countries.map((c) => ({ value: c.id, label: c.name, prefix: c.flag }))} />
          </Field>
          <Field label={tx("memories.composer.placeOptional")} htmlFor="mem-place" hint={placeChoices.length || allPlaces ? undefined : cityId ? tx("memories.composer.noPlacesInCity") : tx("memories.composer.noPlaces")}>
            <Pick
              id="mem-place"
              label={tx("common.place")}
              value={placeId}
              onChange={pickPlace}
              placeholder="—"
              options={[
                ...placeChoices.map((p) => ({ value: p.id, label: cityId && !allPlaces ? p.name : `${p.name} · ${cityName(p.city_id) ?? ""}` })),
                ...(cityId && !allPlaces && places.length > placeChoices.length ? [{ value: OTHER, label: tx("memories.composer.otherPlace") }] : []),
              ]}
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={tx("common.type")}>
            <div role="radiogroup" aria-label={tx("memories.composer.memoryType")} className="inline-flex w-full rounded-[10px] border border-border bg-surface p-0.5">
              {(["before", "during", "after"] as const).map((t) => {
                const on = (memoryType || autoType) === t;
                return (
                  <Tooltip key={t} content={`${MEMORY_TYPE_HINT[t]}${!memoryType && t === autoType ? " (from the date)" : ""}`}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setValue("memory_type", t === autoType ? "" : t, { shouldDirty: true })}
                      className={cn("h-8 flex-1 rounded-[8px] text-[13px] font-medium text-muted transition-colors hover:text-ink max-md:h-10", on && "bg-ink text-bg hover:text-bg")}
                    >
                      {MEMORY_TYPE_LABEL[t]}
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          </Field>
          <Field label={tx("memories.composer.sharing")}>
            <Controller
              control={control}
              name="is_private"
              render={({ field }) => (
                <label className="flex h-10 items-center gap-2.5 text-sm">
                  <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} aria-label={tx("memories.card.private")} />
                  <Lock className="size-3.5 text-muted" /> {tx("memories.card.private")} <span className="text-xs text-muted">{tx("memories.composer.privateHint")}</span>
                </label>
              )}
            />
            <Controller
              control={control}
              name="exclude_from_recap"
              render={({ field }) => (
                <label className="flex h-10 items-center gap-2.5 text-sm">
                  <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} aria-label={tx("memories.composer.excludeFromRecap")} />
                  <Sparkles className="size-3.5 text-muted" /> {tx("memories.composer.excludeFromRecap")}
                </label>
              )}
            />
          </Field>
        </div>
        <Field label={tx("common.tags")}>
          <div className="flex flex-wrap items-center gap-1.5 rounded-[10px] border border-border bg-surface p-1.5">
            {tags.map((t) => (
              <span key={t} className="inline-flex h-7 items-center gap-1 rounded-full bg-surface-2 px-2.5 text-xs font-medium">
                #{t}
                <button type="button" aria-label={tx("common.removeNamed", { name: t })} onClick={() => setValue("tags", tags.filter((x) => x !== t), { shouldDirty: true })}>
                  <X className="size-3 text-muted" />
                </button>
              </span>
            ))}
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addTag();
                }
              }}
              onBlur={addTag}
              placeholder={tx("memories.composer.addTagPlaceholder")}
              className="h-7 min-w-24 flex-1 bg-transparent px-1.5 text-sm outline-none"
              aria-label={tx("memories.composer.addTag")}
            />
          </div>
        </Field>
      </FormSection>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => setDishOpen(true)} disabled={pending} className="me-auto">
          <UtensilsCrossed /> {tx("food.tried.titleNew")}
        </Button>
        <Button variant="secondary" onClick={cancel} disabled={pending}>
          {tx("common.cancel")}
        </Button>
        {!memory || wasDraft ? (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => {
              asDraft.current = true;
              void onSubmit();
            }}
          >
            <FilePen /> {wasDraft ? tx("memories.composer.saveDraft") : tx("memories.composer.saveAsDraft")}
          </Button>
        ) : null}
        <SubmitButton form={formId} pending={pending}>
          {wasDraft ? (
            <>
              <Send /> {tx("memories.composer.publish")}
            </>
          ) : (
            <>
              <PenLine /> {memory ? tx("common.saveChanges") : tx("memories.composer.save")}
            </>
          )}
        </SubmitButton>
      </div>
      {dishOpen && <TriedSheet dish={null} preset={{ date: date || null, cityId: cityId || null, countryCode: ws.cities.find((c) => c.id === cityId)?.country_code ?? null }} onClose={() => setDishOpen(false)} />}
    </div>
  );
}

/** "From your photos: 28 Jul 2017 · Moscow · Red Square. [Apply] [Ignore]" */
function AutofillNote({ autofill, onApply, onIgnore }: { autofill: NonNullable<ReturnType<typeof autofillFromPhotos>>; onApply: () => void; onIgnore: () => void }) {
  const t = useTranslations();
  const parts = [autofill.date ? fmtDate(autofill.date, "d MMM yyyy") : null, autofill.city?.name, autofill.place?.name].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-visited-soft px-3 py-2 text-sm" role="note">
      <Sparkles className="size-4 shrink-0 text-visited" />
      <span className="min-w-0 flex-1">
        {t.rich("memories.composer.fromPhotos", { values: parts, b: (c) => <b>{c}</b> })}
      </span>
      <Button size="sm" variant="secondary" className="h-7 px-2.5" onClick={onApply}>
        {t("common.apply")}
      </Button>
      <Button size="sm" variant="ghost" className="h-7 px-2.5" onClick={onIgnore}>
        {t("memories.exif.ignore")}
      </Button>
    </div>
  );
}

/** Inline composer card used at the top of the Memories page. */
export function MemoryComposerCard() {
  const t = useTranslations();
  const ws = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  const hint = useMemo(() => t("memories.composer.promptNamed", { name: ws.displayName.split(" ")[0] || "traveller" }), [ws.displayName]);
  if (!ws.trips.length) return null;
  return (
    <div className="card p-4 sm:p-5">
      {expanded ? (
        <MemoryForm autoFocus onDone={() => setExpanded(false)} onCancel={() => setExpanded(false)} />
      ) : (
        <button type="button" onClick={() => setExpanded(true)} className="flex w-full items-center gap-3 text-start text-muted">
          <span className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent">
            <PenLine className="size-4" />
          </span>
          <span className="flex-1 text-[15px]">{hint}</span>
          <span className="hidden text-xs sm:block">{t("memories.composer.promptHint")}</span>
        </button>
      )}
    </div>
  );
}

export function MemoryDialog({ open, onOpenChange, preset }: { open: boolean; onOpenChange: (o: boolean) => void; preset?: MemoryPreset }) {
  const t = useTranslations();
  const ws = useWorkspace();
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={t("common.newMemory")} className="max-w-xl">
      {ws.trips.length ? (
        <div className="pb-2">
          <MemoryForm preset={preset} onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} autoFocus />
        </div>
      ) : (
        <p className="rounded-xl bg-surface-2 p-4 text-sm text-muted">{t("memories.composer.createTripFirst")}</p>
      )}
    </ResponsiveDialog>
  );
}

export function MemoryEditDialog({ memory, onOpenChange }: { memory: MemoryVM; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} title={t("memories.composer.editTitle")} className="max-w-xl">
      <div className="pb-2">
        <MemoryForm memory={memory} onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />
      </div>
    </ResponsiveDialog>
  );
}
