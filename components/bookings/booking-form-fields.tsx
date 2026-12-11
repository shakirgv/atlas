"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Marker } from "maplibre-gl";
import { FileUp, Link2, Loader2, MapPin, Paperclip, Sparkles, X } from "lucide-react";
import { airportLine, loadAirports, searchAirports, shortAirportName, toAirport, type Airport, type AirportRow } from "@/lib/airports";
import { countryName } from "@/lib/countries";
import type { Endpoint } from "@/lib/booking-model";
import { zoneLabel } from "@/lib/booking-time";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import type { DocumentType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { distanceKm } from "@/lib/geo";
import { useGeocode } from "@/hooks/use-geocode";
import { DatePartsField } from "@/components/forms/date-parts-field";
import { useBaseMap } from "@/components/map/maplibre";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";

/** The airport list, loaded once on first use. */
export function useAirports(enabled = true) {
  const [rows, setRows] = useState<AirportRow[] | null>(null);
  useEffect(() => {
    if (!enabled || rows) return;
    let alive = true;
    void loadAirports().then((r) => alive && setRows(r));
    return () => {
      alive = false;
    };
  }, [enabled, rows]);
  return rows;
}

/** A small "auto-filled" marker next to a label. */
export function AutoMark({ on }: { on?: boolean }) {
  const t = useTranslations();
  if (!on) return null;
  return (
    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-wishlist-soft px-1.5 py-0.5 align-middle text-[10px] font-semibold text-wishlist">
      <Sparkles className="size-2.5" /> {t("bookings.form.autoFilled")}
    </span>
  );
}

type Option<T> = { key: string; label: string; hint?: string; value: T };

/** A text field with suggestions listed under it (arrows, Enter, Escape). Typing anything is allowed. */
function Suggest<T>({ id, value, onText, options, onPick, placeholder, loading, className, inputClassName, autoFocus, ariaLabel }: { id: string; value: string; onText: (v: string) => void; options: Option<T>[]; onPick: (v: T) => void; placeholder?: string; loading?: boolean; className?: string; inputClassName?: string; autoFocus?: boolean; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useId();
  const show = open && options.length > 0;
  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        value={value}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={show}
        aria-controls={list}
        aria-autocomplete="list"
        className={inputClassName}
        onChange={(e) => {
          onText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, options.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            onPick(options[active]!.value);
            setOpen(false);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {loading ? <Loader2 className="absolute right-3 top-3 size-4 animate-spin text-muted" /> : null}
      {show ? (
        <ul id={list} role="listbox" className="mt-1 max-h-64 overflow-auto rounded-xl border border-border bg-surface p-1 shadow-lg">
          {options.map((o, i) => (
            <li
              key={o.key}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(o.value);
                setOpen(false);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("cursor-pointer rounded-lg px-2.5 py-2 text-sm", i === active && "bg-surface-2")}
            >
              <span className="block break-words">{o.label}</span>
              {o.hint ? <span className="block break-words text-xs text-muted">{o.hint}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** "GYD", "Baku" or "Heydar": picks fill the code, city, country, coordinates and zone. */
export function AirportField({ id, label, value, endpoint, onChange, autoFocus }: { id: string; label: string; value: string; endpoint: Endpoint | null; onChange: (label: string, endpoint: Endpoint | null) => void; autoFocus?: boolean }) {
  const rows = useAirports();
  const text = value;
  const options = useMemo(() => (rows && text.trim().length >= 2 && text !== endpoint?.code ? searchAirports(rows, text, 8) : []).map((a) => ({ key: a.code, label: `${a.code} · ${shortAirportName(a.name)}`, hint: [a.city, a.country ? countryName(a.country) : null].filter(Boolean).join(", "), value: a })), [rows, text, endpoint?.code]);
  const pick = (a: Airport) => onChange(a.code, { code: a.code, name: a.name, city: a.city, country: a.country, lat: a.lat, lng: a.lng, tz: a.tz });
  return (
    <div>
      <Suggest
        id={id}
        ariaLabel={label}
        value={text}
        autoFocus={autoFocus}
        placeholder={tr("bookings.form.airportPlaceholder")}
        loading={!rows && text.length >= 2}
        inputClassName="uppercase placeholder:normal-case"
        onText={(t) => {
          const code = t.trim().toUpperCase();
          const exact = rows && /^[A-Z]{3}$/.test(code) ? rows.find((r) => r[0] === code) : null;
          onChange(exact ? code : t, exact ? { ...toAirport(exact) } : null);
        }}
        options={options}
        onPick={pick}
      />
      {endpoint?.name ? <p className="mt-1 break-words text-xs text-muted">{airportLine({ code: endpoint.code ?? "", name: endpoint.name, city: endpoint.city ?? "", country: endpoint.country ?? "" })}</p> : null}
    </div>
  );
}

type ZoneCity = { city: string; country: string; tz: string; lat: number; lng: number };

/** Cities that have an airport: each with its zone. Enough to place a station in its zone. */
function useZoneCities(rows: AirportRow[] | null): ZoneCity[] {
  return useMemo(() => {
    if (!rows) return [];
    const seen = new Map<string, ZoneCity>();
    for (const r of rows) {
      if (!r[2]) continue;
      const key = `${r[2]}|${r[3]}`;
      if (!seen.has(key)) seen.set(key, { city: r[2], country: r[3], tz: r[6], lat: r[4], lng: r[5] });
    }
    return [...seen.values()];
  }, [rows]);
}

/** The zone at a point: that of the nearest airport, which is right everywhere but along a zone border. */
export function zoneNear(rows: AirportRow[] | null, lat: number, lng: number): string | null {
  if (!rows) return null;
  let best: { tz: string; km: number } | null = null;
  for (const r of rows) {
    if (Math.abs(r[4] - lat) > 4 || Math.abs(r[5] - lng) > 6) continue;
    const km = distanceKm({ lat, lng }, { lat: r[4], lng: r[5] });
    if (!best || km < best.km) best = { tz: r[6], km };
  }
  return best?.tz ?? null;
}

/** A station: free text, stations used in other bookings, and a city that sets the zone. */
export function StationField({ id, label, value, endpoint, suggestions, onChange }: { id: string; label: string; value: string; endpoint: Endpoint | null; suggestions: { label: string; endpoint: Endpoint | null }[]; onChange: (label: string, endpoint: Endpoint | null) => void }) {
  const tx = useTranslations();
  const rows = useAirports();
  const cities = useZoneCities(rows);
  const [cityText, setCityText] = useState(endpoint?.city ?? "");
  // A city set from outside (a picked suggestion, a paste) replaces what was typed.
  const [shownCity, setShownCity] = useState(endpoint?.city);
  if (endpoint?.city !== shownCity) {
    setShownCity(endpoint?.city);
    setCityText(endpoint?.city ?? "");
  }
  const stationOptions = useMemo(() => {
    const q = value.trim().toLowerCase();
    return suggestions.filter((s) => s.label.toLowerCase() !== q && (!q || s.label.toLowerCase().includes(q))).slice(0, 6).map((s) => ({ key: s.label, label: s.label, hint: s.endpoint?.city ? tx("bookings.form.cityUsedBefore", { city: s.endpoint.city }) : tx("bookings.form.usedBefore"), value: s }));
  }, [suggestions, value]);
  const cityOptions = useMemo(() => {
    const q = cityText.trim().toLowerCase();
    if (q.length < 2 || q === endpoint?.city?.toLowerCase()) return [];
    return cities
      .filter((c) => c.city.toLowerCase().startsWith(q))
      .slice(0, 8)
      .map((c) => ({ key: `${c.city}|${c.country}`, label: `${c.city}, ${c.country}`, hint: zoneLabel(c.tz), value: c }));
  }, [cities, cityText, endpoint?.city]);
  return (
    <div className="flex flex-col gap-1.5">
      <Suggest id={id} ariaLabel={label} value={value} placeholder={tx("bookings.form.stationPlaceholder")} onText={(t) => onChange(t, endpoint)} options={stationOptions} onPick={(s) => onChange(s.label, s.endpoint ?? endpoint)} />
      <Suggest
        id={`${id}-city`}
        ariaLabel={`${label}: city`}
        value={cityText}
        placeholder={tx("bookings.form.cityForZone")}
        loading={!rows && cityText.length >= 2}
        onText={(t) => {
          setCityText(t);
          if (!t.trim()) onChange(value, endpoint ? { ...endpoint, city: null, country: null, tz: null } : null);
        }}
        options={cityOptions}
        onPick={(c) => {
          setCityText(c.city);
          onChange(value, { ...(endpoint ?? {}), city: c.city, country: c.country, tz: c.tz, lat: endpoint?.lat ?? c.lat, lng: endpoint?.lng ?? c.lng });
        }}
      />
    </div>
  );
}

/** An address with search and a pin on the map (labels in English). The pin also sets the zone. */
export function AddressField({ id, label, value, endpoint, near, onChange, placeholder }: { id: string; label: string; value: string; endpoint: Endpoint | null; near?: { lat: number; lng: number } | null; onChange: (label: string, endpoint: Endpoint | null) => void; placeholder?: string }) {
  const tx = useTranslations();
  const rows = useAirports();
  const [query, setQuery] = useState("");
  const [mapOpen, setMapOpen] = useState(false);
  const geo = useGeocode(query, { near: endpoint?.lat != null && endpoint?.lng != null ? { lat: endpoint.lat, lng: endpoint.lng } : near, enabled: query.length >= 3 });
  const options = geo.results.slice(0, 6).map((r) => ({ key: r.id, label: r.label || r.name, hint: [r.city, r.countryCode].filter(Boolean).join(", "), value: r }));
  const setPin = (lat: number, lng: number, extra: Partial<Endpoint> = {}) => onChange(value, { ...(endpoint ?? {}), ...extra, lat, lng, tz: zoneNear(rows, lat, lng) ?? endpoint?.tz ?? null });
  return (
    <div className="flex flex-col gap-1.5">
      <Suggest
        id={id}
        ariaLabel={label}
        value={value}
        placeholder={placeholder}
        loading={geo.loading}
        onText={(t) => {
          setQuery(t);
          onChange(t, endpoint);
        }}
        options={options}
        onPick={(r) => {
          setQuery("");
          onChange(r.label || r.name, { ...(endpoint ?? {}), name: r.name, city: r.city, country: r.countryCode, lat: r.lat, lng: r.lng, tz: zoneNear(rows, r.lat, r.lng) });
        }}
      />
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Button type="button" variant="ghost" size="sm" onClick={() => setMapOpen((o) => !o)} aria-expanded={mapOpen}>
          <MapPin /> {endpoint?.lat != null ? (mapOpen ? tx("bookings.form.hideMap") : tx("bookings.form.movePin")) : tx("bookings.form.pickOnMap")}
        </Button>
        {endpoint?.lat != null && endpoint.lng != null ? (
          <span className="num">
            {tx("places.dialog.pinned")} {endpoint.lat.toFixed(4)}, {endpoint.lng.toFixed(4)}
            {endpoint.tz ? ` · ${zoneLabel(endpoint.tz)}` : ""}
          </span>
        ) : null}
        {endpoint?.lat != null ? (
          <button type="button" className="underline-offset-2 hover:underline" onClick={() => onChange(value, endpoint ? { ...endpoint, lat: null, lng: null } : null)}>
            {tx("bookings.form.removePin")}
          </button>
        ) : null}
      </div>
      {mapOpen ? <PinMap pin={endpoint?.lat != null && endpoint.lng != null ? { lat: endpoint.lat, lng: endpoint.lng } : null} center={near ?? null} onPick={(lat, lng) => setPin(lat, lng)} /> : null}
    </div>
  );
}

/** Click to put the pin. */
function PinMap({ pin, center, onPick }: { pin: { lat: number; lng: number } | null; center: { lat: number; lng: number } | null; onPick: (lat: number, lng: number) => void }) {
  const t = useTranslations();
  const start = pin ?? center ?? { lat: 40.4093, lng: 49.8671 };
  const { container, map } = useBaseMap({ center: [start.lat, start.lng], zoom: pin ? 15 : center ? 12 : 3, onClick: onPick });
  const marker = useRef<Marker | null>(null);
  useEffect(() => {
    if (!map) return;
    if (!pin) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) marker.current = new Marker({ color: "#E8532F" }).setLngLat([pin.lng, pin.lat]).addTo(map);
    else marker.current.setLngLat([pin.lng, pin.lat]);
  }, [map, pin]);
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div ref={container} className="h-56 w-full" role="application" aria-label={t("bookings.form.mapHint")} />
    </div>
  );
}

/** A date (the app's day / month / year picker) and a time, with the zone it's in and the day shift. */
export function DateTimeField({ id, label, date, time, onDate, onTime, tz, note, invalid }: { id: string; label: string; date: string; time: string; onDate: (v: string) => void; onTime: (v: string) => void; tz: string | null; note?: React.ReactNode; invalid?: boolean }) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <DatePartsField id={id} label={label} value={date} onChange={onDate} invalid={invalid} shortMonths />
        <Input type="time" aria-label={t("bookings.card.zoneTime", { city: label })} value={time} onChange={(e) => onTime(e.target.value)} className="w-28 shrink-0" step={300} />
      </div>
      <p className="num min-h-4 text-xs text-muted">
        {tz ? zoneLabel(tz) : t("bookings.form.pickPlaceForZone")}
        {note ? <span className="ml-1.5 font-medium text-ink">{note}</span> : null}
      </p>
    </div>
  );
}

export type PendingFile = { key: string; file: File };
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/heic,.pdf,.jpg,.jpeg,.png,.webp,.heic";

/** Attachments: files to upload on save (PDF or images, 10 MB each) and existing documents to link. */
export function AttachmentsField({
  linked,
  documents,
  files,
  onLink,
  onUnlink,
  onFiles,
  onRemoveFile,
  onReadPdf,
  error,
}: {
  linked: { id: string; title: string; type: string }[];
  documents: { id: string; title: string; type: string }[];
  files: PendingFile[];
  onLink: (id: string) => void;
  onUnlink: (id: string) => void;
  onFiles: (files: File[]) => void;
  onRemoveFile: (key: string) => void;
  /** Read a PDF's text into "Paste confirmation". */
  onReadPdf?: (file: File) => void;
  error?: string | null;
}) {
  const t = useTranslations();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const unlinked = documents.filter((d) => !linked.some((l) => l.id === d.id));
  const icon = (type: string) => (DOCUMENT_TYPE_META[type as DocumentType] ?? DOCUMENT_TYPE_META.other).icon;
  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFiles([...e.dataTransfer.files]);
        }}
        className={cn("flex flex-col items-center gap-1.5 rounded-xl border border-dashed px-4 py-4 text-center text-sm transition-colors", over ? "border-accent bg-accent-soft" : "border-border bg-surface-2/60")}
      >
        <FileUp className="size-5 text-accent" />
        <p>
          {tr.rich("bookings.form.dropFiles", {
            choose: (c) => (
              <button type="button" className="font-medium text-accent underline-offset-2 hover:underline" onClick={() => input.current?.click()}>
                {c}
              </button>
            ),
          })}
        </p>
        <p className="text-xs text-muted">{t("bookings.form.attachmentsHint")}</p>
        <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }} />
      </div>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      {linked.length || files.length ? (
        <ul className="flex flex-col gap-1">
          {linked.map((d) => {
            const Icon = icon(d.type);
            return (
              <li key={d.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-sm">
                <Icon className="size-4 shrink-0 text-accent" />
                <span className="min-w-0 flex-1 truncate">{d.title}</span>
                <button type="button" onClick={() => onUnlink(d.id)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-ink/5" aria-label={t("common.removeNamed", { name: d.title })}>
                  <X className="size-3.5" />
                </button>
              </li>
            );
          })}
          {files.map((f) => (
            <li key={f.key} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-sm">
              <Paperclip className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate">{f.file.name}</span>
              <span className="text-xs text-muted">{t("bookings.form.uploadsOnSave")}</span>
              {onReadPdf && f.file.type === "application/pdf" ? (
                <button type="button" onClick={() => onReadPdf(f.file)} className="rounded-md px-1.5 py-1 text-xs font-medium text-accent hover:bg-accent-soft">
                  {t("bookings.form.readText")}
                </button>
              ) : null}
              <button type="button" onClick={() => onRemoveFile(f.key)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-ink/5" aria-label={t("common.removeNamed", { name: f.file.name })}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {unlinked.length ? (
        <label className="flex items-center gap-2 text-sm">
          <Link2 className="size-4 shrink-0 text-muted" />
          <span className="sr-only">{t("bookings.form.linkExisting")}</span>
          <NativeSelect
            value=""
            onChange={(e) => {
              if (e.target.value) onLink(e.target.value);
            }}
            className="flex-1"
          >
            <option value="">{t("bookings.form.linkExistingPick")}</option>
            {unlinked.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
    </div>
  );
}

