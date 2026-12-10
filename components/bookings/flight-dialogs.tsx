"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, FileUp, Loader2, Pencil, Ticket, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteFlight, flightDayMemories, importFlightsCsv, saveFlightExtras, saveManualFlight, type FlightMemory } from "@/actions/flights";
import { airlineByCode, airlineByName, loadAirlineRows, parseFlightNumber, searchAirlines, type AirlineRow } from "@/lib/airline-data";
import { airportByCode, airportLine, type AirportRow } from "@/lib/airports";
import type { Endpoint } from "@/lib/booking-model";
import { fmtMinutes, zoneLabel } from "@/lib/booking-time";
import { parseCsvRecords } from "@/lib/csv";
import { fmtDate } from "@/lib/dates";
import { fmtClock, fmtDistance } from "@/lib/format";
import {
  AIRCRAFT_SUGGESTIONS,
  CABIN_LABEL,
  CABINS,
  CSV_FIELD_LABEL,
  CSV_FIELDS,
  FLIGHT_REASONS,
  FLIGHT_STATUS_LABEL,
  flightsFromCsv,
  guessMapping,
  REASON_LABEL,
  routeLabel,
  SEAT_POSITION_LABEL,
  SEAT_POSITIONS,
  skipDuplicates,
  type CsvField,
  type CsvMapping,
  type FlightLookups,
  type FlightView,
} from "@/lib/flights";
import { cn } from "@/lib/utils";
import { StaticMap } from "@/components/map/static-map";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { SuggestInput } from "@/components/ui/suggest-input";
import { useConfirm } from "@/components/ui/confirm";
import { AirlineBadge } from "./airline-badge";
import { AirportField, useAirports } from "./booking-form-fields";

/** The airline list, loaded once on first use. */
function useAirlines() {
  const [rows, setRows] = useState<AirlineRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    void loadAirlineRows().then((r) => alive && setRows(r));
    return () => {
      alive = false;
    };
  }, []);
  return rows;
}

const timeOf = (local: string | null) => (local ? fmtClock(local.slice(11, 16)) : null);

/* ---------------------------------------------------------------- detail */

export function FlightDetail({ flight: f, onClose, onEdit }: { flight: FlightView; onClose: () => void; onEdit: () => void }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [pending, start] = useTransition();
  const [memories, setMemories] = useState<FlightMemory[] | null>(null);
  const [extras, setExtras] = useState({ aircraft: f.aircraft ?? "", seat_position: f.seat_position ?? "", cabin: f.cabin ?? "", reason: f.reason ?? "", notes: f.notes ?? "" });
  const dirty = extras.aircraft !== (f.aircraft ?? "") || extras.seat_position !== (f.seat_position ?? "") || extras.cabin !== (f.cabin ?? "") || extras.reason !== (f.reason ?? "") || extras.notes !== (f.notes ?? "");

  useEffect(() => {
    let alive = true;
    const days = [...new Set([f.date, f.arr_local?.slice(0, 10)].filter((d): d is string => Boolean(d)))];
    void flightDayMemories(days).then((res) => alive && setMemories(res.ok ? res.data : []));
    return () => {
      alive = false;
    };
  }, [f.date, f.arr_local]);

  const save = () =>
    start(async () => {
      const res = await saveFlightExtras(f.id, {
        aircraft: extras.aircraft || null,
        seat_position: (extras.seat_position || null) as never,
        cabin: (extras.cabin || null) as never,
        reason: (extras.reason || null) as never,
        notes: extras.notes || null,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success("Flight saved");
      router.refresh();
    });

  const remove = async () => {
    if (!(await confirm({ title: `Delete the flight ${routeLabel(f)} on ${fmtDate(f.date)}?`, confirmLabel: "Delete flight" }))) return;
    start(async () => {
      const res = await deleteFlight(f.id);
      if (!res.ok) return void toast.error(res.error);
      toast.success("Flight deleted");
      onClose();
      router.refresh();
    });
  };

  const hasCoords = f.from_lat != null && f.from_lng != null && f.to_lat != null && f.to_lng != null;
  const end = (code: string | null, name: string | null, city: string | null, country: string | null) => (code || name ? airportLine({ code: code ?? "", name: name ?? "", city: city ?? "", country: country ?? "" }) : (city ?? "—"));

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={
        <span className="flex items-center gap-2">
          <AirlineBadge code={f.airline_code} name={f.airline_name} className="size-7" />
          {routeLabel(f)}
          {f.flight_number ? <span className="num font-normal text-muted">{f.flight_number}</span> : null}
        </span>
      }
      description={`${fmtDate(f.date, "EEEE, d MMM yyyy")} · ${FLIGHT_STATUS_LABEL[f.shown]}`}
      className="sm:max-w-xl"
    >
      <div className="flex flex-col gap-5 pb-2">
        {hasCoords ? (
          <StaticMap
            className="h-44 rounded-xl"
            label={`Route from ${f.from_code ?? f.from_city} to ${f.to_code ?? f.to_city}`}
            routes={[[{ id: "from", lat: f.from_lat!, lng: f.from_lng! }, { id: "to", lat: f.to_lat!, lng: f.to_lng!, mode: "flight" }]]}
            dots={[
              { lat: f.from_lat!, lng: f.from_lng!, label: f.from_code ?? f.from_city ?? "", showLabel: true },
              { lat: f.to_lat!, lng: f.to_lng!, label: f.to_code ?? f.to_city ?? "", showLabel: true },
            ]}
            fit={[
              { lat: f.from_lat!, lng: f.from_lng! },
              { lat: f.to_lat!, lng: f.to_lng! },
            ]}
            padding={36}
          />
        ) : null}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Fact label="From" value={end(f.from_code, f.from_name, f.from_city, f.from_country)} sub={[timeOf(f.dep_local), zoneLabel(f.from_tz)].filter(Boolean).join(" · ")} />
          <Fact label="To" value={end(f.to_code, f.to_name, f.to_city, f.to_country)} sub={[timeOf(f.arr_local), f.arr_local && f.arr_local.slice(0, 10) !== f.date ? fmtDate(f.arr_local.slice(0, 10), "d MMM") : null, zoneLabel(f.to_tz)].filter(Boolean).join(" · ")} />
          <Fact label="Airline" value={f.airline_name ?? f.airline_code ?? "—"} />
          <Fact label="Flight number" value={f.flight_number ?? "—"} />
          <Fact label="Duration" value={f.minutes ? fmtMinutes(f.minutes) : "—"} sub={f.minutes ? "Scheduled, across time zones" : "Add both times to see it"} />
          <Fact label="Distance" value={f.km != null ? fmtDistance(f.km, { digits: 0 }) : "—"} sub="Great-circle" />
          <Fact label="Seat" value={f.seat ?? "—"} />
          <Fact label="Added" value={f.source === "booking" ? "From a booking" : f.source === "import" ? "Imported from CSV" : "By hand"} />
        </dl>

        {f.booking_id ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
            <Ticket className="size-4 text-accent" aria-hidden />
            <span className="min-w-0 flex-1">Route, times, airline and seat come from the booking.</span>
            <Button asChild variant="secondary" size="sm">
              <Link href={`/bookings?booking=${f.booking_id}`}>Open booking</Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={onEdit}>
              <Pencil /> Edit flight
            </Button>
            <Button variant="ghost" size="sm" onClick={remove} disabled={pending} className="text-danger">
              <Trash2 /> Delete
            </Button>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Aircraft" htmlFor="fl-aircraft">
            <SuggestInput id="fl-aircraft" value={extras.aircraft} suggestions={[...AIRCRAFT_SUGGESTIONS]} onChange={(e) => setExtras({ ...extras, aircraft: e.target.value })} placeholder="A320, B787-9…" maxLength={60} />
          </Field>
          <Field label="Seat position" htmlFor="fl-seatpos">
            <NativeSelect id="fl-seatpos" value={extras.seat_position} onChange={(e) => setExtras({ ...extras, seat_position: e.target.value })}>
              <option value="">Not set</option>
              {SEAT_POSITIONS.map((s) => (
                <option key={s} value={s}>
                  {SEAT_POSITION_LABEL[s]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Cabin" htmlFor="fl-cabin">
            <NativeSelect id="fl-cabin" value={extras.cabin} onChange={(e) => setExtras({ ...extras, cabin: e.target.value })}>
              <option value="">Not set</option>
              {CABINS.map((c) => (
                <option key={c} value={c}>
                  {CABIN_LABEL[c]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Reason" htmlFor="fl-reason">
            <NativeSelect id="fl-reason" value={extras.reason} onChange={(e) => setExtras({ ...extras, reason: e.target.value })}>
              <option value="">Not set</option>
              {FLIGHT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {REASON_LABEL[r]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Notes" htmlFor="fl-notes" className="sm:col-span-2">
            <Textarea id="fl-notes" value={extras.notes} onChange={(e) => setExtras({ ...extras, notes: e.target.value })} maxLength={2000} className="min-h-20" />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button onClick={save} disabled={!dirty || pending}>
            {pending ? <Loader2 className="animate-spin" /> : null} Save
          </Button>
        </div>

        <section aria-label="Memories from that day" className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Memories from that day</h3>
          {memories === null ? (
            <p className="text-sm text-muted">Loading…</p>
          ) : memories.length ? (
            <ul className="flex flex-col gap-1">
              {memories.map((m) => (
                <li key={m.id}>
                  <Link href={`/memories?focus=${m.id}&trip=all`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                    <BookOpen className="size-4 shrink-0 text-accent" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{m.title || "Untitled memory"}</span>
                    <span className="text-xs text-muted">{fmtDate(m.date, "d MMM")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No memories on this day yet.</p>
          )}
        </section>
      </div>
    </ResponsiveDialog>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="break-words font-medium">{value}</dd>
      {sub ? <dd className="text-xs text-muted">{sub}</dd> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- manual */

const endpointOf = (f: FlightView | null, side: "from" | "to"): Endpoint | null => {
  if (!f) return null;
  const p = side === "from" ? { code: f.from_code, name: f.from_name, city: f.from_city, country: f.from_country, lat: f.from_lat, lng: f.from_lng, tz: f.from_tz } : { code: f.to_code, name: f.to_name, city: f.to_city, country: f.to_country, lat: f.to_lat, lng: f.to_lng, tz: f.to_tz };
  return p.code || p.city ? p : null;
};

/** A flight without a booking: added by hand, with airport autocomplete. Booked flights come from their booking. */
export function ManualFlightDialog({ flight, trips, onClose }: { flight: FlightView | null; trips: { id: string; title: string }[]; onClose: () => void }) {
  const router = useRouter();
  const airlines = useAirlines();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [v, setV] = useState(() => ({
    date: flight?.date ?? "",
    number: flight?.flight_number ?? "",
    airline: flight?.airline_name ?? "",
    airlineCode: flight?.airline_code ?? "",
    fromText: flight?.from_code ?? flight?.from_city ?? "",
    from: endpointOf(flight, "from"),
    toText: flight?.to_code ?? flight?.to_city ?? "",
    to: endpointOf(flight, "to"),
    dep: flight?.dep_local?.slice(11, 16) ?? "",
    arrDate: flight?.arr_local?.slice(0, 10) ?? "",
    arr: flight?.arr_local?.slice(11, 16) ?? "",
    seat: flight?.seat ?? "",
    seatPosition: flight?.seat_position ?? "",
    cabin: flight?.cabin ?? "",
    reason: flight?.reason ?? "",
    aircraft: flight?.aircraft ?? "",
    notes: flight?.notes ?? "",
    tripId: flight?.trip_id ?? "",
    cancelled: flight?.status === "cancelled",
  }));
  const set = (patch: Partial<typeof v>) => setV((cur) => ({ ...cur, ...patch }));
  const airlineNames = useMemo(() => (airlines && v.airline.trim().length >= 2 ? searchAirlines(airlines, v.airline, 8).map((a) => a.name) : []), [airlines, v.airline]);

  // A typed flight number names its airline: "TK 335" fills in Turkish Airlines.
  const onNumber = (number: string) => {
    const p = parseFlightNumber(number);
    const a = p && airlines ? airlineByCode(airlines, p.code) : null;
    set({ number, ...(a && (!v.airline || v.airlineCode !== a.code) ? { airline: a.name, airlineCode: a.code } : {}) });
  };

  const submit = () =>
    start(async () => {
      setError(null);
      const named = airlines ? airlineByName(airlines, v.airline) : null;
      const code = parseFlightNumber(v.number)?.code ?? v.airlineCode ?? named?.code ?? null;
      const toEnd = (ep: Endpoint | null, text: string) => (ep ? { code: ep.code ?? null, name: ep.name ?? null, city: ep.city ?? null, country: ep.country ?? null, lat: ep.lat ?? null, lng: ep.lng ?? null, tz: ep.tz ?? null } : { city: text.trim() || null });
      const res = await saveManualFlight(flight?.id ?? null, {
        date: v.date,
        trip_id: v.tripId || null,
        airline_code: code || null,
        airline_name: v.airline || null,
        flight_number: v.number || null,
        from: toEnd(v.from, v.fromText),
        to: toEnd(v.to, v.toText),
        dep_local: v.date && v.dep ? `${v.date}T${v.dep}` : null,
        arr_local: v.arr ? `${v.arrDate || v.date}T${v.arr}` : null,
        seat: v.seat || null,
        seat_position: (v.seatPosition || null) as never,
        cabin: (v.cabin || null) as never,
        reason: (v.reason || null) as never,
        aircraft: v.aircraft || null,
        notes: v.notes || null,
        status: v.cancelled ? "cancelled" : "upcoming",
      });
      if (!res.ok) return void setError(res.error);
      toast.success(flight ? "Flight saved" : "Flight added");
      onClose();
      router.refresh();
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={flight ? "Edit flight" : "Add a flight"}
      description="For flights without a booking. A booked flight is already in the log."
      className="sm:max-w-xl"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending || !v.date || !(v.from || v.fromText.trim()) || !(v.to || v.toText.trim())}>
            {pending ? <Loader2 className="animate-spin" /> : null} {flight ? "Save" : "Add flight"}
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 pb-2 sm:grid-cols-2">
        <Field label="Date" htmlFor="mf-date">
          <Input id="mf-date" type="date" value={v.date} onChange={(e) => set({ date: e.target.value })} required />
        </Field>
        <Field label="Flight number" htmlFor="mf-number" hint="Fills in the airline">
          <Input id="mf-number" value={v.number} onChange={(e) => onNumber(e.target.value)} placeholder="J2 8015" maxLength={12} className="uppercase placeholder:normal-case" />
        </Field>
        <Field label="Airline" htmlFor="mf-airline" className="sm:col-span-2">
          <SuggestInput id="mf-airline" value={v.airline} suggestions={airlineNames} onChange={(e) => set({ airline: e.target.value, airlineCode: "" })} placeholder="Azerbaijan Airlines" maxLength={120} />
        </Field>
        <Field label="From" htmlFor="mf-from">
          <AirportField id="mf-from" label="From airport" value={v.fromText} endpoint={v.from} onChange={(text, ep) => set({ fromText: text, from: ep })} />
        </Field>
        <Field label="To" htmlFor="mf-to">
          <AirportField id="mf-to" label="To airport" value={v.toText} endpoint={v.to} onChange={(text, ep) => set({ toText: text, to: ep })} />
        </Field>
        <Field label="Departure (local time)" htmlFor="mf-dep" hint={zoneLabel(v.from?.tz) || undefined}>
          <Input id="mf-dep" type="time" value={v.dep} onChange={(e) => set({ dep: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Arrival date" htmlFor="mf-arrdate">
            <Input id="mf-arrdate" type="date" value={v.arrDate || v.date} onChange={(e) => set({ arrDate: e.target.value })} />
          </Field>
          <Field label="Arrival (local)" htmlFor="mf-arr" hint={zoneLabel(v.to?.tz) || undefined}>
            <Input id="mf-arr" type="time" value={v.arr} onChange={(e) => set({ arr: e.target.value })} />
          </Field>
        </div>
        <Field label="Seat" htmlFor="mf-seat">
          <Input id="mf-seat" value={v.seat} onChange={(e) => set({ seat: e.target.value })} placeholder="14A" maxLength={12} />
        </Field>
        <Field label="Seat position" htmlFor="mf-seatpos">
          <NativeSelect id="mf-seatpos" value={v.seatPosition} onChange={(e) => set({ seatPosition: e.target.value })}>
            <option value="">Not set</option>
            {SEAT_POSITIONS.map((s) => (
              <option key={s} value={s}>
                {SEAT_POSITION_LABEL[s]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Cabin" htmlFor="mf-cabin">
          <NativeSelect id="mf-cabin" value={v.cabin} onChange={(e) => set({ cabin: e.target.value })}>
            <option value="">Not set</option>
            {CABINS.map((c) => (
              <option key={c} value={c}>
                {CABIN_LABEL[c]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Reason" htmlFor="mf-reason">
          <NativeSelect id="mf-reason" value={v.reason} onChange={(e) => set({ reason: e.target.value })}>
            <option value="">Not set</option>
            {FLIGHT_REASONS.map((r) => (
              <option key={r} value={r}>
                {REASON_LABEL[r]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Aircraft" htmlFor="mf-aircraft">
          <SuggestInput id="mf-aircraft" value={v.aircraft} suggestions={[...AIRCRAFT_SUGGESTIONS]} onChange={(e) => set({ aircraft: e.target.value })} placeholder="A320, B787-9…" maxLength={60} />
        </Field>
        <Field label="Trip" htmlFor="mf-trip">
          <NativeSelect id="mf-trip" value={v.tripId} onChange={(e) => set({ tripId: e.target.value })}>
            <option value="">No trip</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Notes" htmlFor="mf-notes" className="sm:col-span-2">
          <Textarea id="mf-notes" value={v.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={2000} className="min-h-20" />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Checkbox checked={v.cancelled} onCheckedChange={(c) => set({ cancelled: c === true })} aria-label="Cancelled" />
          Cancelled: keep it in the log, but out of the totals
        </label>
        {error ? (
          <p className="text-sm text-danger sm:col-span-2" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </ResponsiveDialog>
  );
}

/* ---------------------------------------------------------------- import */

/** CSV import: map the columns, preview, skip duplicates (date + flight number, or date + route). */
export function ImportFlightsDialog({ existing, onClose }: { existing: FlightView[]; onClose: () => void }) {
  const router = useRouter();
  const airports = useAirports();
  const airlines = useAirlines();
  const [pending, start] = useTransition();
  const [file, setFile] = useState<{ name: string; text: string; records: string[][] } | null>(null);
  const [mapping, setMapping] = useState<CsvMapping>({});

  const lk: FlightLookups | null = useMemo(
    () => (airports && airlines ? { airport: (c) => airportByCode(airports as AirportRow[], c), airline: (c) => airlineByCode(airlines, c), airlineByName: (n) => airlineByName(airlines, n) } : null),
    [airports, airlines],
  );
  const preview = useMemo(() => {
    if (!file || !lk) return null;
    const parsed = flightsFromCsv(file.records.slice(1), mapping, lk);
    const { fresh, duplicates } = skipDuplicates(parsed.flights, existing);
    return { ...parsed, fresh, duplicates, dupLines: new Set(duplicates.map((d) => d.line)) };
  }, [file, lk, mapping, existing]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2_000_000) return void toast.error("The file is too large (2 MB at most).");
    const text = await f.text();
    const records = parseCsvRecords(text);
    if (records.length < 2) return void toast.error("No rows found: the first line should name the columns.");
    setFile({ name: f.name, text, records });
    setMapping(guessMapping(records[0]!));
  };

  const run = () =>
    start(async () => {
      if (!file) return;
      const res = await importFlightsCsv(file.text, mapping);
      if (!res.ok) return void toast.error(res.error);
      const { added, skipped, errors } = res.data;
      toast.success(`${added} ${added === 1 ? "flight" : "flights"} imported${skipped ? `, ${skipped} ${skipped === 1 ? "duplicate" : "duplicates"} skipped` : ""}${errors ? `, ${errors} ${errors === 1 ? "row" : "rows"} with errors` : ""}`);
      onClose();
      router.refresh();
    });

  const headers = file?.records[0] ?? [];
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Import flights from CSV"
      description="One flight per row, with a header row. Airports by their IATA code. Duplicates of flights already in the log are skipped."
      className="sm:max-w-3xl"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={run} disabled={pending || !preview || !preview.fresh.length || mapping.date == null || mapping.from == null || mapping.to == null}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {preview ? `Import ${preview.fresh.length} ${preview.fresh.length === 1 ? "flight" : "flights"}` : "Import"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border px-4 py-3 text-sm hover:bg-surface-2">
          <FileUp className="size-5 text-accent" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{file ? file.name : "Choose a .csv file"}</span>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        {file ? (
          <>
            <fieldset className="grid gap-2 sm:grid-cols-3">
              <legend className="mb-1 text-sm font-semibold">Columns</legend>
              {CSV_FIELDS.map((field: CsvField) => (
                <Field key={field} label={`${CSV_FIELD_LABEL[field]}${["date", "from", "to"].includes(field) ? " *" : ""}`} htmlFor={`csv-${field}`}>
                  <NativeSelect
                    id={`csv-${field}`}
                    value={mapping[field] != null ? String(mapping[field]) : ""}
                    onChange={(e) => setMapping((m) => ({ ...m, [field]: e.target.value === "" ? undefined : Number(e.target.value) }))}
                  >
                    <option value="">Not in the file</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Column ${i + 1}`}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              ))}
            </fieldset>
            {!preview ? (
              <p className="flex items-center gap-2 text-sm text-muted">
                <Loader2 className="size-4 animate-spin" /> Loading airports and airlines…
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-sm">
                  <strong>{preview.fresh.length}</strong> new · <strong>{preview.duplicates.length}</strong> {preview.duplicates.length === 1 ? "duplicate" : "duplicates"} to skip · <strong>{preview.errors.length}</strong> {preview.errors.length === 1 ? "row" : "rows"} with errors
                </p>
                <div className="max-h-64 overflow-auto rounded-xl border border-border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-surface">
                      <tr className="text-left text-muted">
                        <th className="px-2 py-1.5 font-medium">Line</th>
                        <th className="px-2 py-1.5 font-medium">Date</th>
                        <th className="px-2 py-1.5 font-medium">Route</th>
                        <th className="px-2 py-1.5 font-medium">Flight</th>
                        <th className="px-2 py-1.5 font-medium">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...preview.flights.map((f) => ({ line: f.line, date: f.date, route: routeLabel(f), number: f.flight_number ?? "", note: preview.dupLines.has(f.line) ? "Duplicate: skipped" : "New" })), ...preview.errors.map((e) => ({ line: e.line, date: "", route: "", number: "", note: e.message }))]
                        .sort((a, b) => a.line - b.line)
                        .slice(0, 200)
                        .map((r) => (
                          <tr key={r.line} className="border-t border-border">
                            <td className="num px-2 py-1">{r.line}</td>
                            <td className="num px-2 py-1">{r.date}</td>
                            <td className="px-2 py-1">{r.route}</td>
                            <td className="num px-2 py-1">{r.number}</td>
                            <td className={cn("px-2 py-1", r.note === "New" ? "text-visited" : r.note.startsWith("Duplicate") ? "text-muted" : "text-danger")}>{r.note}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="text-xs text-muted">Columns it recognises: date, flight number, airline, from, to, departure, arrival, aircraft, seat, seat position, cabin, reason, notes. Dates as 2027-02-14 or 14.02.2027; times as 08:05 local.</p>
        )}
      </div>
    </ResponsiveDialog>
  );
}
