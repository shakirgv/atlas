"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Check, Loader2, Lock, X } from "lucide-react";
import { toast } from "sonner";
import { locateStop, updateStop } from "@/actions/itinerary";
import { DERIVED_ONLY_KINDS, derivedKind, ITEM_KIND_META, ITEM_KINDS, itemKind, typeForKind, type ItemKind } from "@/lib/item-icons";
import { durationLabel, fromMinutes, toMinutes, type PlanStop } from "@/lib/day-plan";
import { defaultVisitMinutes } from "@/lib/place-visit";
import { fmtTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";
import { PlacePicker, type PickerPlace, type Pick } from "./place-picker";

/** "930" → "09:30", "9:5" → "09:05", "14.30" → "14:30". Anything else stays as typed, for the form to refuse. */
export function normalizeTime(raw: string): string {
  const v = raw.trim().replace(".", ":");
  if (!v) return "";
  let m = /^(\d{1,2}):(\d{1,2})$/.exec(v);
  if (!m && /^\d{3,4}$/.test(v)) m = /^(\d{1,2})(\d{2})$/.exec(v);
  if (!m && /^\d{1,2}$/.test(v)) m = [v, v, "0"] as unknown as RegExpExecArray;
  if (!m) return v;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return v;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const isTime = (v: string) => /^\d{2}:\d{2}$/.test(v);

/** A time typed as text, so an empty one can say "Optional". Tidied on blur. */
function TimeField({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder: string }) {
  return (
    <Input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => onChange(normalizeTime(e.target.value))}
      inputMode="numeric"
      placeholder={placeholder}
      aria-label={label}
      maxLength={5}
      className={cn("tabular-nums", value && !isTime(normalizeTime(value)) && "ring-2 ring-danger/50")}
    />
  );
}

export function StopForm({
  stop,
  places,
  near,
  cityName,
  onDone,
  onLocal,
}: {
  stop: PlanStop;
  places: PickerPlace[];
  near: { lat: number; lng: number } | null;
  cityName: string | null;
  onDone: () => void;
  onLocal?: (patch: Partial<PlanStop>) => void;
}) {
  const tx = useTranslations();
  const [pending, start] = useTransition();
  const startPlace = places.find((p) => p.id === stop.place_id) ?? null;
  const [title, setTitle] = useState(stop.title);
  const [from, setFrom] = useState(fmtTime(stop.start_time));
  const [to, setTo] = useState(fmtTime(stop.end_time));
  const [place, setPlace] = useState<PickerPlace | null>(startPlace);
  // A point found on the map: saved as a new place when the form is.
  const [poi, setPoi] = useState<Extract<Pick, { kind: "poi" }>["poi"] | null>(null);
  const [kind, setKind] = useState<ItemKind>(itemKind(stop, startPlace?.category));
  const [kindTouched, setKindTouched] = useState(Boolean(stop.kind));
  const [notes, setNotes] = useState(stop.notes ?? "");
  const [fixed, setFixed] = useState(Boolean(stop.fixed_time));

  const category = poi?.category ?? place?.category ?? null;
  const naturalKind = derivedKind({ type: stop.type, title }, category);
  const minutes = isTime(from) && isTime(to) && toMinutes(to) > toMinutes(from) ? toMinutes(to) - toMinutes(from) : null;

  const pick = (p: Pick) => {
    const next = p.kind === "place" ? p.place : null;
    setPlace(next);
    setPoi(p.kind === "poi" ? p.poi : null);
    const cat = p.kind === "place" ? p.place.category : p.kind === "poi" ? p.poi.category : null;
    if (!kindTouched) setKind(derivedKind({ type: stop.type, title }, cat));
    if (p.kind === "place" && !title.trim()) setTitle(p.place.name);
    // The visit's usual length gives the end time, still editable.
    const visit = p.kind === "place" ? (p.place.visit_minutes ?? defaultVisitMinutes(p.place.category)) : p.kind === "poi" ? defaultVisitMinutes(p.poi.category) : null;
    const s = normalizeTime(from);
    if (visit && isTime(s)) setTo(fromMinutes(toMinutes(s) + visit));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const s = normalizeTime(from);
    const t = normalizeTime(to);
    if ((s && !isTime(s)) || (t && !isTime(t))) return void toast.error(tx("itinerary.stop.useHhmm"));
    if (!title.trim()) return void toast.error(tx("itinerary.stop.titleRequired"));
    const custom = kindTouched && kind !== naturalKind ? kind : null;
    start(async () => {
      let placeId = place?.id ?? null;
      if (poi) {
        const res = await locateStop(stop.id, poi);
        if (!res.ok) return void toast.error(res.error);
        placeId = res.data.placeId;
      }
      const res = await updateStop(
        stop.id,
        { title: title.trim(), type: typeForKind(kind), start_time: s || null, end_time: t || null, place_id: placeId, notes: notes.trim() || null },
        { kind: custom, fixed_time: fixed },
      );
      if (!res.ok) return void toast.error(res.error);
      if (res.data.needsMigration && (custom || fixed)) toast.warning(res.data.needsMigration);
      else toast.success(tx("itinerary.stop.updated"));
      onLocal?.({ title: title.trim(), start_time: s || null, end_time: t || null, place_id: placeId, notes: notes.trim() || null, kind: custom, fixed_time: fixed });
      onDone();
    });
  };

  return (
    <form className="flex flex-col gap-2" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
      <Input value={title} onChange={(e) => setTitle(e.target.value)} aria-label={tx("common.title")} placeholder={tx("itinerary.stop.name")} autoFocus />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[6.5rem_6.5rem_minmax(0,1fr)]">
        <TimeField value={from} onChange={setFrom} label={tx("itinerary.stop.startTime")} placeholder={tx("itinerary.stop.startPlaceholder")} />
        <TimeField value={to} onChange={setTo} label={tx("itinerary.stop.endTime")} placeholder={tx("itinerary.stop.endPlaceholder")} />
        <NativeSelect
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as ItemKind);
            setKindTouched(true);
          }}
          aria-label={tx("itinerary.stop.type")}
          className="col-span-2 sm:col-span-1"
        >
          {ITEM_KINDS.filter((k) => !DERIVED_ONLY_KINDS.includes(k) || k === naturalKind).map((k) => (
            <option key={k} value={k}>
              {ITEM_KIND_META[k].label}
              {k === naturalKind && category ? " (from place)" : ""}
            </option>
          ))}
        </NativeSelect>
      </div>
      <p className="-mt-0.5 min-h-4 text-xs text-muted" aria-live="polite">
        {minutes ? <span className="tabular-nums">{durationLabel(minutes)}</span> : isTime(normalizeTime(from)) ? tx("itinerary.stop.noEndTime") : ""}
        {kindTouched && kind !== naturalKind && <span> · {tr("itinerary.stop.customType")}</span>}
      </p>
      <PlacePicker
        places={places}
        value={place?.id ?? null}
        near={near}
        cityName={cityName}
        onPick={pick}
        trigger={
          poi ? (
            <button type="button" className="flex h-11 w-full min-w-0 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-start text-sm">
              <span className="min-w-0 flex-1 truncate">{poi.name}</span>
              <span className="shrink-0 text-xs text-muted">{tx("itinerary.stop.newPlace")}</span>
            </button>
          ) : undefined
        }
      />
      <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tx("itinerary.print.notes")} rows={2} className="min-h-14" aria-label={tx("itinerary.print.notes")} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
          <Switch checked={fixed} onCheckedChange={setFixed} aria-label={tx("itinerary.stop.fixedTime")} />
          <Lock className="size-3.5 text-muted" /> {tx("itinerary.stop.fixedTime")}
        </label>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" type="button" onClick={onDone}>
            <X /> {tx("common.cancel")}
          </Button>
          <Button size="sm" type="submit" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Check />} {tx("common.save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
