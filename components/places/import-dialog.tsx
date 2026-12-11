"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AlertTriangle, FileUp, Loader2, MapPinOff } from "lucide-react";
import { toast } from "sonner";
import { importPlaces, listPlaceStubs } from "@/actions/places";
import { guessCategory, IMPORT_ACCEPT, isDuplicateOf, MAX_IMPORT_ROWS, nearestCity, parseImportFile, type ImportRow } from "@/lib/google-import";
import { normalizeName } from "@/lib/normalize-name";
import { PLACE_CATEGORIES, type PlaceCategory } from "@/lib/types";
import { PLACE_CATEGORY_META } from "@/lib/icons";

import type { GeoResult } from "@/lib/geocode";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { NativeSelect } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useWorkspace } from "@/components/shell/workspace";

type Row = ImportRow & { cityId: string; category: PlaceCategory; selected: boolean; duplicate: boolean };
type Stub = { city_id: string; name: string; lat: number | null; lng: number | null };
type Summary = { imported: number; skippedDuplicates: number; withoutPin: number };

const PAGE = 100;
const GEOCODE_LIMIT = 200;

/** Import from Google Maps: pick a file, check the preview, import the rows you want. The file is read in this browser. */
export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const fileInput = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [fileName, setFileName] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [defaultCity, setDefaultCity] = useState("");
  const [stubs, setStubs] = useState<Stub[]>([]);
  const [shown, setShown] = useState(PAGE);
  const [locating, setLocating] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [pending, start] = useTransition();
  const cities = ws.cities;
  const cityName = (id: string) => cities.find((c) => c.id === id)?.name ?? "";

  useEffect(() => {
    if (!open) return;
    void listPlaceStubs().then((res) => res.ok && setStubs(res.data));
  }, [open]);

  // Marks rows already saved in their city, and repeats inside the file itself (the later one is the repeat).
  const withDuplicates = (list: Row[]): Row[] => {
    const seen = new Set<string>();
    return list.map((r) => {
      const key = r.cityId ? `${r.cityId}:${normalizeName(r.name).replace(/\s+/g, "")}` : "";
      const repeat = key !== "" && seen.has(key);
      if (key) seen.add(key);
      const duplicate = Boolean(r.cityId) && (repeat || isDuplicateOf(r, r.cityId, stubs));
      return { ...r, duplicate, selected: r.selected && !duplicate };
    });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSummary(null);
    try {
      const parsed = await parseImportFile(file);
      if (!parsed.rows.length) {
        setRows([]);
        return void setError(t("places.import.noPlaces"));
      }
      setFileName(file.name);
      setTruncated(parsed.truncated);
      setShown(PAGE);
      const first: Row[] = parsed.rows.map((r) => {
        const city = r.lat != null && r.lng != null ? nearestCity({ lat: r.lat, lng: r.lng }, cities) : null;
        const cityId = city?.id ?? defaultCity;
        return { ...r, cityId, category: guessCategory(r.name, r.note), selected: Boolean(cityId), duplicate: false };
      });
      setRows(withDuplicates(first));
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : t("places.import.unreadable"));
    }
  };

  const patch = (index: number, change: Partial<Row>) => setRows((list) => withDuplicates(list.map((r) => (r.index === index ? { ...r, ...change } : r))));

  // The default city fills rows that have no city yet.
  const applyDefaultCity = (id: string) => {
    setDefaultCity(id);
    setRows((list) => withDuplicates(list.map((r) => (r.cityId ? r : { ...r, cityId: id, selected: Boolean(id) }))));
  };

  const needsPin = rows.filter((r) => r.lat == null && r.cityId);
  const locate = async () => {
    const targets = needsPin.slice(0, GEOCODE_LIMIT);
    setLocating({ done: 0, total: targets.length });
    let done = 0;
    const queue = [...targets];
    const found = new Map<number, { lat: number; lng: number }>();
    const worker = async () => {
      while (queue.length) {
        const r = queue.shift()!;
        const city = cities.find((c) => c.id === r.cityId);
        // Only the title and the city's name leave this browser, to TomTom through Atlas's own search.
        const sp = new URLSearchParams({ q: `${r.name} ${city?.name ?? ""}`.trim(), layer: "any", poi: "1" });
        if (city?.lat != null && city.lng != null) {
          sp.set("lat", String(city.lat));
          sp.set("lng", String(city.lng));
        }
        try {
          const res = await fetch(`/api/geocode?${sp}`);
          const json = (await res.json()) as { results?: GeoResult[] };
          const hit = json.results?.[0];
          if (hit) found.set(r.index, { lat: hit.lat, lng: hit.lng });
        } catch {
          // This row stays without a pin.
        }
        setLocating({ done: ++done, total: targets.length });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setRows((list) => withDuplicates(list.map((r) => (found.has(r.index) ? { ...r, ...found.get(r.index)! } : r))));
    setLocating(null);
    toast.success(`${tr("units.locations", { count: found.size })} found`);
  };

  const chosen = rows.filter((r) => r.selected && r.cityId);
  const dupCount = rows.filter((r) => r.duplicate).length;
  const missingCount = rows.filter((r) => r.lat == null).length;
  const allSelectable = rows.filter((r) => r.cityId && !r.duplicate);
  const allOn = allSelectable.length > 0 && allSelectable.every((r) => r.selected);
  const cityOptions = useMemo(() => cities.map((c) => ({ value: c.id, label: c.name })), [cities]);

  const submit = () =>
    start(async () => {
      const res = await importPlaces(
        chosen.map((r) => ({ name: r.name, city_id: r.cityId, category: r.category, lat: r.lat, lng: r.lng, address: r.address, url: r.url, note: r.note })),
      );
      if (!res.ok) return void toast.error(res.error);
      setSummary({ ...res.data, skippedDuplicates: res.data.skippedDuplicates + dupCount });
      setRows([]);
    });

  const close = (o: boolean) => {
    if (!o) {
      setRows([]);
      setSummary(null);
      setError(null);
      setFileName("");
    }
    onOpenChange(o);
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={close}
      title={t("places.import.title")}
      description={t("places.import.description")}
      className="max-w-4xl"
      footer={
        summary ? (
          <Button onClick={() => close(false)}>{t("places.bulk.done")}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => close(false)}>
              {t("places.import.cancel")}
            </Button>
            <Button onClick={submit} disabled={!chosen.length || pending}>
              {pending && <Loader2 className="animate-spin" />} {t("places.import.button")} {chosen.length ? tr("units.places", { count: chosen.length }) : "places"}
            </Button>
          </>
        )
      }
    >
      {summary ? (
        <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-4 text-sm" role="status" data-testid="import-summary">
          <p className="text-base font-semibold">{tr("units.places", { count: summary.imported })} imported</p>
          <p className="text-muted">{tr("units.places", { count: summary.skippedDuplicates })} skipped as duplicates</p>
          <p className="text-muted">{tr("units.places", { count: summary.withoutPin })} need a location. Open them in Places with the Missing pin filter.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <input ref={fileInput} type="file" accept={IMPORT_ACCEPT} className="sr-only" aria-label={t("places.import.chooseFileLabel")} onChange={(e) => void onFile(e.target.files?.[0])} />
            <Button variant="secondary" onClick={() => fileInput.current?.click()}>
              <FileUp /> {fileName ? t("places.import.chooseAnother") : t("places.import.chooseFile")}
            </Button>
            {fileName && <span className="truncate text-sm text-muted">{fileName}</span>}
          </div>
          {error && (
            <p className="flex items-start gap-2 rounded-xl bg-danger-soft p-3 text-sm" role="alert">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" /> {error}
            </p>
          )}
          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex min-w-48 flex-1 flex-col gap-1 text-[13px] font-medium">
                  {t("places.import.defaultCity")}
                  <Combobox value={defaultCity} onChange={applyDefaultCity} options={cityOptions} placeholder={t("places.form.chooseCity")} searchPlaceholder={t("places.import.searchCities")} emptyText={t("places.form.noCityMatch")} />
                </label>
                <Button variant="secondary" onClick={() => void locate()} disabled={!needsPin.length || Boolean(locating)}>
                  {locating ? <Loader2 className="animate-spin" /> : <MapPinOff />}
                  {locating ? t("places.import.lookingUp", { done: locating.done, total: locating.total }) : t("places.importDialog.find", { locations: tr("units.locations", { count: Math.min(needsPin.length, GEOCODE_LIMIT) }) })}
                </Button>
              </div>
              {truncated && <p className="text-xs text-muted">{t("places.import.truncated", { max: MAX_IMPORT_ROWS })}</p>}
              <p className="text-xs text-muted" data-testid="import-counts">
                {tr("units.rows", { count: rows.length })} · {chosen.length} selected · {dupCount} already saved · {missingCount} without a location. Looking up locations sends only the title and the city name to the search service.
              </p>
              <div className="max-h-[50vh] overflow-auto rounded-xl border border-border">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="sticky top-0 border-b border-border bg-surface text-left text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th className="w-10 px-3 py-2">
                        <Checkbox checked={allOn} aria-label={t("places.import.selectAll")} onCheckedChange={(v) => setRows((list) => list.map((r) => (r.cityId && !r.duplicate ? { ...r, selected: v === true } : r)))} />
                      </th>
                      <th className="px-3 py-2 font-medium">{t("places.import.name")}</th>
                      <th className="px-3 py-2 font-medium">{t("places.table.city")}</th>
                      <th className="px-3 py-2 font-medium">{t("places.table.category")}</th>
                      <th className="px-3 py-2 font-medium">{t("places.import.location")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.slice(0, shown).map((r) => (
                      <tr key={r.index} className={r.duplicate ? "bg-planned-soft/50" : undefined}>
                        <td className="px-3 py-2">
                          <Checkbox checked={r.selected} disabled={!r.cityId} aria-label={t("places.import.importRow", { name: r.name })} onCheckedChange={(v) => patch(r.index, { selected: v === true })} />
                        </td>
                        <td className="px-3 py-2">
                          <span className="font-medium">{r.name}</span>
                          {r.duplicate && <span className="ml-2 rounded-full bg-planned-soft px-2 py-0.5 text-[11px] font-medium">{t("places.import.alreadySaved")}</span>}
                        </td>
                        <td className="px-3 py-2">
                          <NativeSelect value={r.cityId} onChange={(e) => patch(r.index, { cityId: e.target.value, selected: Boolean(e.target.value) })} aria-label={t("places.import.cityFor", { name: r.name })} className="h-9 min-w-36">
                            <option value="">{t("places.import.pickCity")}</option>
                            {cities.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </NativeSelect>
                        </td>
                        <td className="px-3 py-2">
                          <NativeSelect value={r.category} onChange={(e) => patch(r.index, { category: e.target.value as PlaceCategory })} aria-label={t("places.import.categoryFor", { name: r.name })} className="h-9 min-w-32">
                            {PLACE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {PLACE_CATEGORY_META[c].label}
                              </option>
                            ))}
                          </NativeSelect>
                        </td>
                        <td className="px-3 py-2 text-xs text-muted">{r.lat != null ? <span className="num">{r.lat.toFixed(3)}, {r.lng!.toFixed(3)}</span> : t("places.import.needsLocation")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > shown && (
                <Button variant="secondary" className="self-center" onClick={() => setShown((n) => n + PAGE)}>
                  {t("common.show")} {Math.min(PAGE, rows.length - shown)} more
                </Button>
              )}
              {rows.some((r) => !r.cityId) && <p className="text-xs text-muted">Rows without a city can&apos;t be imported until you pick one{defaultCity ? "" : ", or choose a city above"}. {cityName(defaultCity) && t("places.import.usingCity", { city: cityName(defaultCity) })}</p>}
            </>
          )}
        </div>
      )}
    </ResponsiveDialog>
  );
}
