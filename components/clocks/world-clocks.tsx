"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock3, Loader2, Moon, Plus, Sun, X } from "lucide-react";
import { toast } from "sonner";
import { savePrefs } from "@/actions/settings";
import { useNow } from "@/hooks/use-now";
import { todayIso } from "@/lib/dates";
import { MAX_CUSTOM_CLOCKS, readPrefs, type ClockZone } from "@/lib/prefs";
import { formatLocalTime, zoneCity } from "@/lib/timezones";
import { callAcross, goodCallHours, offsetFromHome, offsetLabel, worldClocks, type ClockRole, type WorldClock } from "@/lib/world-clocks";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useWorkspace } from "@/components/shell/workspace";
import { AnalogClock, isNight, wallClock } from "./analog-clock";

const ROLE_LABEL: Record<ClockRole, string> = { get home() { return tr("clocks.role.home"); }, get current() { return tr("clocks.role.current"); }, get next() { return tr("clocks.role.next"); }, custom: "" };

/** The clocks from the workspace: home (Settings), the city of today and the next one (real trips only), my own zones. */
export function useWorldClocks() {
  const ws = useWorkspace();
  const prefsRaw = (ws.settings as { prefs?: unknown } | null)?.prefs;
  const custom = useMemo(() => readPrefs(prefsRaw).clocks.zones, [prefsRaw]);
  const homeTz = ws.settings?.home_timezone ?? null;
  const clocks = useMemo(() => {
    const real = new Set(ws.trips.filter((t) => !t.is_sample).map((t) => t.id));
    const tcs = new Set(ws.countries.filter((c) => real.has(c.trip_id)).map((c) => c.id));
    const cities = ws.cities.filter((c) => tcs.has(c.trip_country_id)).map((c) => ({ name: c.name, tz: c.tz, arrive: c.arrive_date, depart: c.depart_date }));
    return worldClocks({ home: { tz: homeTz, city: ws.settings?.home_city ?? null }, cities, today: todayIso(), custom });
  }, [ws.trips, ws.countries, ws.cities, ws.settings?.home_city, homeTz, custom]);
  return { clocks, homeTz, custom };
}

function ClockRow({ clock, now, homeTz, large }: { clock: WorldClock; now: Date; homeTz: string | null; large?: boolean }) {
  const off = clock.role === "home" ? null : offsetLabel(offsetFromHome(clock.tz, homeTz, now));
  return (
    <li className="flex items-center justify-between gap-3 py-1.5">
      <span className="min-w-0">
        <span className={cn("block truncate font-medium", large && "text-base")}>{clock.label}</span>
        <span className="block text-xs text-muted">{[ROLE_LABEL[clock.role], off && off !== "same time" ? `${off} from home` : off].filter(Boolean).join(" · ")}</span>
      </span>
      <span className={cn("font-semibold tabular-nums", large ? "text-2xl" : "text-base")}>{formatLocalTime(clock.tz, now)}</span>
    </li>
  );
}

/** Dashboard card: a live round clock per zone, with the city, the time and how far it is from home. */
export function WorldClocksCard() {
  const t = useTranslations();
  const now = useNow(1_000);
  const { clocks, homeTz } = useWorldClocks();
  if (clocks.length < 2 || !now) return null;
  return (
    <section className="card p-4" aria-label={t("clocks.title")}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Clock3 className="size-4 text-accent" aria-hidden /> {t("clocks.title")}
      </h2>
      <ul className={cn("grid gap-x-2 gap-y-4", clocks.length === 2 || clocks.length === 4 ? "grid-cols-2" : "grid-cols-3")}>
        {clocks.map((c) => {
          const off = c.role === "home" ? null : offsetLabel(offsetFromHome(c.tz, homeTz, now));
          const night = isNight(wallClock(c.tz, now).h);
          const time = formatLocalTime(c.tz, now);
          return (
            <li key={c.tz} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
              <AnalogClock tz={c.tz} now={now} size={clocks.length > 3 ? 88 : 100} label={`${c.label}: ${time}`} />
              <span className="mt-1 flex max-w-full items-center gap-1 truncate text-sm font-medium">
                {night ? <Moon className="size-3.5 shrink-0 text-muted" aria-label={t("clocks.night")} /> : <Sun className="size-3.5 shrink-0 text-[#F2A93B]" aria-label={t("clocks.day")} />}
                <span className="truncate">{c.label.split(",")[0]}</span>
              </span>
              <span className="text-lg font-semibold leading-none tabular-nums">{time}</span>
              <span className="text-xs text-muted">{[ROLE_LABEL[c.role], off && off !== "same time" ? off : off ? "same time" : null].filter(Boolean).join(" · ")}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Top bar: the clocks in a popover, a call planner and my own zones. */
export function ClockPopover() {
  const t = useTranslations();
  const now = useNow(30_000);
  const { clocks, homeTz, custom } = useWorldClocks();
  const [tab, setTab] = useState<"clocks" | "call" | "zones">("clocks");
  if (!clocks.length) return null;
  const first = clocks.find((c) => c.role === "current") ?? clocks[0]!;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="hidden h-9 items-center gap-1.5 rounded-[10px] border border-border bg-surface px-2.5 text-sm font-medium tabular-nums shadow-[0_1px_2px_rgb(0_0_0/0.04)] hover:bg-surface-2 sm:inline-flex" aria-label={t("clocks.title")}>
          <Clock3 className="size-4 text-muted" aria-hidden />
          {now ? formatLocalTime(first.tz, now) : "--:--"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3">
        <div role="tablist" className="mb-2 flex gap-1 text-sm">
          {(
            [
              ["clocks", t("clocks.tabs.clocks")],
              ["call", t("clocks.tabs.call")],
              ["zones", t("clocks.tabs.zones")],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("rounded-lg px-2.5 py-1 font-medium", tab === k ? "bg-ink text-bg" : "text-muted hover:text-ink")}>
              {label}
            </button>
          ))}
        </div>
        {tab === "clocks" && now && (
          <ul className="divide-y divide-border">
            {clocks.map((c) => (
              <ClockRow key={c.tz} clock={c} now={now} homeTz={homeTz} />
            ))}
          </ul>
        )}
        {tab === "call" && <CallPlanner clocks={clocks} />}
        {tab === "zones" && <ZoneEditor zones={custom} />}
      </PopoverContent>
    </Popover>
  );
}

function CallPlanner({ clocks }: { clocks: WorldClock[] }) {
  const t = useTranslations();
  const [fromTz, setFromTz] = useState(clocks[0]!.tz);
  const [date, setDate] = useState(todayIso());
  const [time, setTime] = useState("10:00");
  const slots = useMemo(() => (/^\d{2}:\d{2}$/.test(time) && /^\d{4}-\d{2}-\d{2}$/.test(date) ? callAcross(clocks, fromTz, date, time) : []), [clocks, fromTz, date, time]);
  const good = useMemo(() => goodCallHours(clocks, fromTz, date), [clocks, fromTz, date]);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <NativeSelect aria-label={t("clocks.call.zone")} value={fromTz} onChange={(e) => setFromTz(e.target.value)} className="col-span-2">
          {clocks.map((c) => (
            <option key={c.tz} value={c.tz}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
        <Input type="date" aria-label={t("clocks.call.date")} value={date} onChange={(e) => setDate(e.target.value)} />
        <Input type="time" aria-label={t("clocks.call.time")} value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      <ul className="divide-y divide-border">
        {slots.map((s) => (
          <li key={s.tz} className="flex items-center justify-between py-1.5">
            <span>{s.label}</span>
            <span className={cn("tabular-nums", !s.awake && "text-muted")}>
              {s.time}
              {s.dayShift ? <span className="ms-1 text-xs">{s.dayShift > 0 ? t("clocks.call.nextDay") : t("clocks.call.dayBefore")}</span> : null}
              {!s.awake && <span className="ms-1 text-xs">{t("clocks.call.asleep")}</span>}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{good.length ? t("clocks.call.goodHours", { from: good[0]!, to: `${String(Number(good.at(-1)!.slice(0, 2)) + 1).padStart(2, "0")}:00`, city: clocks.find((c) => c.tz === fromTz)?.label ?? "" }) : t("clocks.call.noGoodHours")}</p>
    </div>
  );
}

function allZones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
}

function ZoneEditor({ zones }: { zones: ClockZone[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const all = useMemo(() => allZones(), []);
  const q = query.trim().toLowerCase().replace(/\s+/g, "_");
  const matches = q.length >= 2 ? all.filter((z) => z.toLowerCase().includes(q) && !zones.some((x) => x.tz === z)).slice(0, 6) : [];
  const save = (next: ClockZone[]) =>
    start(async () => {
      const res = await savePrefs({ clocks: { zones: next } });
      if (!res.ok) return void toast.error(res.error);
      setQuery("");
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-2 text-sm">
      {zones.length ? (
        <ul className="divide-y divide-border">
          {zones.map((z) => (
            <li key={z.tz} className="flex items-center justify-between py-1.5">
              <span>
                {z.label || zoneCity(z.tz)} <span className="text-xs text-muted">{z.tz}</span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={t("clocks.zones.remove", { name: z.label || zoneCity(z.tz) })} disabled={pending} onClick={() => save(zones.filter((x) => x.tz !== z.tz))}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">{t("clocks.zones.empty", { count: MAX_CUSTOM_CLOCKS })}</p>
      )}
      {zones.length < MAX_CUSTOM_CLOCKS && (
        <>
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("clocks.zones.searchPlaceholder")} aria-label={t("clocks.zones.search")} />
          {matches.map((z) => (
            <button key={z} type="button" disabled={pending} onClick={() => save([...zones, { tz: z, label: zoneCity(z) }])} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-surface-2">
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4 text-muted" />} {zoneCity(z)} <span className="text-xs text-muted">{z}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
