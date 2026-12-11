"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, CalendarPlus, ChevronDown, Coffee, Loader2, MoonStar, Plane, Sun, SunDim } from "lucide-react";
import { toast } from "sonner";
import { addWellbeingStops } from "@/actions/itinerary";
import { MAX_FLIGHT_MINUTES } from "@/lib/booking-time";
import { fmtDate } from "@/lib/dates";
import { hhmm, PROPOSAL_TITLE, proposalNote, wellbeingProposals, type ProposalKind, type WellbeingProposal } from "@/lib/jetlag-legs";
import { jetlagDisclaimer } from "@/lib/jetlag";
import { localDate, plansFor, shiftBadge, type FlightLeg, type JetLagPlan, type PlanDay, type SleepProfile } from "@/lib/jetlag-plan";
import { wallTimeToUtc, zoneCity } from "@/lib/timezones";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, Segmented } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

type Plan = Extract<JetLagPlan, { kind: "plan" }>;


const DAY_MS = 86_400_000;
const keyOf = (p: JetLagPlan) => p.chain.legs[0]!.id;

/**
 * Trip page → Jet lag: one row per journey (out, between countries, home), each opening into its plan.
 * The next journey that needs a plan starts open. General sleep, light and caffeine timing only, never
 * medication. "Add to itinerary" saves the ticked steps as Wellbeing stops, only on apply.
 */
export function JetLagCard({ tripId, legs, missing = [], sleep, dayDates }: { tripId: string; legs: FlightLeg[]; missing?: string[]; sleep: SleepProfile; dayDates: string[] }) {
  const t = useTranslations();
  const plans = useMemo(() => plansFor(legs, sleep), [legs, sleep]);
  const [open, setOpen] = useState<Set<string>>(() => {
    const real = plans.filter((p) => p.kind === "plan");
    const now = Date.now();
    const first = real.find((p) => p.chain.arrive.getTime() + 3 * DAY_MS >= now) ?? real[0];
    return new Set(first ? [keyOf(first)] : []);
  });
  const toggle = (k: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  return (
    <section id="jetlag" className="card flex flex-col gap-3 p-4 sm:p-5" aria-labelledby="jetlag-title">
      <div className="flex items-center gap-2">
        <MoonStar className="size-5 text-accent" aria-hidden />
        <h2 id="jetlag-title" className="text-lg font-semibold">
          {t("jetlag.card.title")}
        </h2>
      </div>
      {missing.length > 0 && (
        <p className="rounded-lg bg-planned-soft px-3 py-2 text-sm">
          {missing.length === 1 ? t("jetlag.card.missingOne", { title: missing[0]! }) : t("jetlag.card.missingMany", { count: missing.length })}{" "}
          <a href="/bookings" className="font-medium text-accent">
            {t("jetlag.card.openBookings")}
          </a>
        </p>
      )}
      {!plans.length ? (
        !missing.length && <p className="text-sm text-muted">{t("jetlag.card.noFlights")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
          {plans.map((p) => (
            <li key={keyOf(p)}>{p.kind === "none" ? <JourneyHeader plan={p} /> : <Journey plan={p} open={open.has(keyOf(p))} onToggle={() => toggle(keyOf(p))} tripId={tripId} dayDates={dayDates} />}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">{jetlagDisclaimer()}</p>
    </section>
  );
}

const routeText = (plan: JetLagPlan) => `${plan.chain.fromLabel || zoneCity(plan.chain.fromTz)} → ${plan.chain.toLabel || zoneCity(plan.chain.toTz)}`;

function ShiftChip({ shift }: { shift: number }) {
  const t = useTranslations();
  const b = shiftBadge(shift);
  return <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-surface-2 px-2 text-xs font-medium tabular-nums">{b.direction === "none" ? t("jetlag.card.sameTime") : `${b.hours} ${b.direction}`}</span>;
}

/** A journey that needs no plan: one line. */
function JourneyHeader({ plan }: { plan: JetLagPlan }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 sm:px-4">
      <span className="min-w-0 font-medium">{routeText(plan)}</span>
      <span className="text-sm text-muted">{fmtDate(localDate(plan.chain.depart, plan.chain.fromTz), "d MMM")}</span>
      <ShiftChip shift={plan.shift} />
      <span className="ms-auto inline-flex h-6 items-center rounded-full bg-visited-soft px-2 text-xs font-medium">{t("jetlag.card.noAdjustment")}</span>
    </div>
  );
}

function Journey({ plan, open, onToggle, tripId, dayDates }: { plan: Plan; open: boolean; onToggle: () => void; tripId: string; dayDates: string[] }) {
  const pre = plan.days.filter((d) => d.phase === "pre").length;
  const post = plan.days.filter((d) => d.phase === "post").length;
  const panel = `jetlag-${keyOf(plan)}`;
  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2.5 text-start hover:bg-surface-2/60 sm:px-4">
        <span className="min-w-0 font-medium">{routeText(plan)}</span>
        <span className="text-sm text-muted">{fmtDate(localDate(plan.chain.depart, plan.chain.fromTz), "d MMM")}</span>
        <ShiftChip shift={plan.shift} />
        <span className="ms-auto flex items-center gap-2 text-xs text-muted">
          <span className="max-sm:hidden">
            {tr("jetlag.card.summary", { before: pre, after: post })}
          </span>
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </span>
      </button>
      {open && (
        <div id={panel} className="px-3 pb-4 sm:px-4">
          <PlanView plan={plan} tripId={tripId} dayDates={dayDates} />
        </div>
      )}
    </div>
  );
}

function PlanView({ plan, tripId, dayDates }: { plan: Plan; tripId: string; dayDates: string[] }) {
  const t = useTranslations();
  const [axis, setAxis] = useState<"home" | "dest">("home");
  const [adding, setAdding] = useState(false);
  const tz = axis === "home" ? plan.chain.fromTz : plan.chain.toTz;
  const otherTz = axis === "home" ? plan.chain.toTz : plan.chain.fromTz;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Legend />
        <Segmented
          size="sm"
          value={axis}
          onChange={setAxis}
          options={[
            { value: "home", label: t("jetlag.card.zoneTime", { city: zoneCity(plan.chain.fromTz) }) },
            { value: "dest", label: t("jetlag.card.zoneTime", { city: zoneCity(plan.chain.toTz) }) },
          ]}
        />
      </div>
      <Nights plan={plan} tz={tz} otherTz={otherTz} />
      <Tips plan={plan} />
      <Button variant="secondary" size="sm" className="self-start" onClick={() => setAdding(true)}>
        <CalendarPlus /> {t("jetlag.card.addToItinerary")}
      </Button>
      {adding && <ProposalsDialog plan={plan} tripId={tripId} dayDates={dayDates} onClose={() => setAdding(false)} />}
    </div>
  );
}

const PHASE_SHORT: Record<PlanDay["phase"], string> = { get pre() { return tr("jetlag.card.phase.pre"); }, get flight() { return tr("jetlag.card.flightShort"); }, get post() { return tr("jetlag.card.phase.post"); } };
const HOUR_MS = 3_600_000;
/** The bars run noon to noon, so a night's sleep is one piece in the middle. */
const AXIS = ["12:00", "18:00", "00:00", "06:00", "12:00"];

type Piece = { kind: "sleep" | "light_seek" | "light_avoid"; start: Date; end: Date };

/**
 * One row per plan day, from noon of that day to noon of the next in the chosen zone: the last coffee, light to
 * avoid, sleep, waking and the morning's daylight read left to right. Every piece carries its own icon and times.
 */
function Nights({ plan, tz, otherTz }: { plan: Plan; tz: string; otherTz: string }) {
  const all: Piece[] = plan.days.flatMap((d) => d.blocks.filter((b): b is Piece => b.kind === "sleep" || b.kind === "light_seek" || b.kind === "light_avoid"));
  return (
    <div className="flex flex-col">
      <div className="ms-[92px] flex justify-between pb-1 text-[10px] text-muted tabular-nums sm:ms-[112px]" aria-hidden>
        {AXIS.map((h, i) => (
          <span key={i}>{h}</span>
        ))}
      </div>
      <ol className="flex flex-col divide-y divide-border border-y border-border">
        {plan.days.map((d) => (
          <li key={`${d.phase}${d.index}`} className={cn("flex items-start gap-3 py-2", d.phase === "flight" && "bg-[#4B7BA8]/[0.06]")}>
            <span className="w-[80px] shrink-0 pt-0.5 sm:w-[100px]">
              <span className="block text-sm font-medium">
                {PHASE_SHORT[d.phase]}
                {d.phase === "flight" ? "" : ` ${d.index}`}
              </span>
              <span className="block text-xs text-muted">{fmtDate(d.date, "EEE d MMM")}</span>
            </span>
            <div className="min-w-0 flex-1">{d.phase === "flight" ? <FlightLine plan={plan} day={d} tz={tz} /> : <NightBar day={d} pieces={all} tz={tz} otherTz={otherTz} />}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function NightBar({ day, pieces, tz, otherTz }: { day: PlanDay; pieces: Piece[]; tz: string; otherTz: string }) {
  const tx = useTranslations();
  // Noon before this day's bedtime, in the chosen zone.
  const from = wallTimeToUtc(`${localDate(new Date(day.bed.getTime() - 12 * HOUR_MS), tz)}T12:00`, tz);
  const to = new Date(from.getTime() + 24 * HOUR_MS);
  const pct = (t: Date) => Math.min(100, Math.max(0, ((t.getTime() - from.getTime()) / (24 * HOUR_MS)) * 100));
  const inside = pieces.filter((p) => p.end > from && p.start < to);
  const coffee = day.caffeineCutoff >= from && day.caffeineCutoff < to ? pct(day.caffeineCutoff) : null;
  const t = (d: Date) => hhmm(d, tz);
  // The morning after this night: where the sleep bar ends.
  const up = day.blocks.find((b) => b.kind === "sleep")?.end ?? day.wake;
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-7 rounded-md bg-surface-2">
        {inside.map((p) => {
          const left = pct(p.start);
          const width = pct(p.end) - left;
          const label = `${t(p.start)}–${t(p.end)}`;
          const S = PIECE[p.kind];
          return (
            <span
              key={`${p.kind}${p.start.getTime()}`}
              title={`${S.label} ${label} · ${hhmm(p.start, otherTz)}–${hhmm(p.end, otherTz)} ${zoneCity(otherTz)}`}
              className={cn("absolute top-0.5 bottom-0.5 flex items-center gap-1 overflow-hidden rounded px-1.5 text-[11px] font-medium whitespace-nowrap", S.className)}
              style={{ left: `${left}%`, width: `${width}%` }}
            >
              <S.icon className="size-3 shrink-0" aria-hidden />
              {width > 22 ? label : null}
            </span>
          );
        })}
        {coffee != null && (
          <span className="absolute -top-1 -bottom-1 flex flex-col items-center" style={{ left: `${coffee}%` }} title={tx("jetlag.card.lastCoffee", { time: t(day.caffeineCutoff) })}>
            <span className="w-0.5 flex-1 bg-danger" />
          </span>
        )}
      </div>
      <p className="text-xs text-muted tabular-nums">
        <Coffee className="me-1 inline size-3 text-danger" aria-hidden />
        {tr("jetlag.card.coffeeUntil", { time: t(day.caffeineCutoff) })} · <MoonStar className="mx-1 inline size-3" aria-hidden />
        {tx("jetlag.card.bed")} {t(day.bed)} <span className="opacity-70">({hhmm(day.bed, otherTz)} {zoneCity(otherTz)})</span> · <Sun className="mx-1 inline size-3 text-[#D9822B]" aria-hidden />
        {tr("jetlag.card.upAt", { time: t(up) })} <span className="opacity-70">({hhmm(up, otherTz)} {zoneCity(otherTz)})</span>
      </p>
    </div>
  );
}

function FlightLine({ plan, day, tz }: { plan: Plan; day: PlanDay; tz: string }) {
  const t = useTranslations();
  const toTz = plan.chain.toTz;
  const board = day.notes.flatMap((n) => (n.code === "sleep_on_board" ? [`${hhmm(n.start, toTz)}–${hhmm(n.end, toTz)}`] : []));
  const uniqueBoard = [...new Set(board)];
  const long = plan.chain.legs.flatMap((l) => {
    const h = (wallTimeToUtc(l.arriveLocal, l.toTz).getTime() - wallTimeToUtc(l.departLocal, l.fromTz).getTime()) / HOUR_MS;
    return h * 60 > MAX_FLIGHT_MINUTES ? [Math.round(h)] : [];
  });
  return (
    <div className="flex flex-col gap-1 text-sm">
      {plan.chain.legs.map((l) => {
        const dep = wallTimeToUtc(l.departLocal, l.fromTz);
        const arr = wallTimeToUtc(l.arriveLocal, l.toTz);
        const days = Math.round((Date.parse(`${localDate(arr, tz)}T00:00:00Z`) - Date.parse(`${localDate(dep, tz)}T00:00:00Z`)) / DAY_MS);
        return (
          <span key={l.id} className="flex flex-wrap items-center gap-x-1.5 tabular-nums">
            <Plane className="size-3.5 text-[#4B7BA8]" aria-hidden />
            <span className="font-medium">
              {hhmm(dep, tz)} → {hhmm(arr, tz)}
              {days > 0 ? <sup className="ms-0.5 text-[10px]">+{days}</sup> : null}
            </span>
            <span className="text-xs text-muted">
              {l.fromLabel} → {l.toLabel}
            </span>
          </span>
        );
      })}
      {long.length > 0 && (
        <span className="flex items-center gap-1.5 text-xs font-medium text-danger">
          <AlertTriangle className="size-3.5" aria-hidden />
          {long.length === 1 ? t("jetlag.card.longFlight", { hours: long[0] }) : t("jetlag.card.longFlights")}
        </span>
      )}
      <span className="flex items-center gap-1.5 text-xs text-muted">
        <MoonStar className="size-3.5" aria-hidden />
        {uniqueBoard.length ? t("jetlag.card.sleepOnBoard", { times: uniqueBoard.join(", "), city: zoneCity(toTz) }) : t("jetlag.card.stayAwake")}
      </span>
    </div>
  );
}

const PIECE: Record<Piece["kind"], { label: string; icon: typeof Sun; className: string }> = {
  sleep: { get label() { return tr("jetlag.blocks.sleep"); }, icon: MoonStar, className: "bg-[#5A6B8C] text-white" },
  light_seek: { get label() { return tr("jetlag.card.getDaylight"); }, icon: Sun, className: "bg-[#F2A93B]/85 text-[#3d2a05]" },
  light_avoid: { get label() { return tr("jetlag.blocks.lightAvoid"); }, icon: SunDim, className: "bg-ink/15 text-ink" },
};

/** What to do, said once per phase instead of on every day. */
function Tips({ plan }: { plan: Plan }) {
  const tx = useTranslations();
  const bigEast = plan.days.some((d) => d.notes.some((n) => n.code === "big_east_light"));
  const tips: { title: string; text: string }[] = [
    { title: tx("jetlag.tips.before"), text: tx(plan.direction === "east" ? "jetlag.tips.beforeEarlier" : "jetlag.tips.beforeLater", { minutes: plan.stepMinutes }) },
    { title: tx("jetlag.tips.onBoard"), text: tx("jetlag.tips.onBoardText") },
    { title: tx("jetlag.tips.after"), text: bigEast ? `${tx("jetlag.tips.afterText")} ${tx("jetlag.tips.bigEast")}` : tx("jetlag.tips.afterText") },
  ];
  return (
    <dl className="grid gap-3 rounded-lg bg-surface-2/60 p-3 text-sm sm:grid-cols-3">
      {tips.map((t) => (
        <div key={t.title}>
          <dt className="text-xs font-medium text-muted">{t.title}</dt>
          <dd>{t.text}</dd>
        </div>
      ))}
    </dl>
  );
}

function Legend() {
  const t = useTranslations();
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label={t("jetlag.card.legend")}>
      {(Object.keys(PIECE) as Piece["kind"][]).map((k) => {
        const S = PIECE[k];
        return (
          <li key={k} className="flex items-center gap-1.5">
            <span className={cn("grid h-4 w-5 place-items-center rounded", S.className)}>
              <S.icon className="size-2.5" aria-hidden />
            </span>
            {S.label}
          </li>
        );
      })}
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3.5 w-0.5 bg-danger" /> {t("jetlag.blocks.caffeine")}
      </li>
    </ul>
  );
}

const KIND_ICON: Record<ProposalKind, typeof Sun> = { light_seek: Sun, light_avoid: SunDim, caffeine: Coffee, bed: MoonStar };

function ProposalsDialog({ plan, tripId, dayDates, onClose }: { plan: Plan; tripId: string; dayDates: string[]; onClose: () => void }) {
  const t = useTranslations();
  const proposals = useMemo(() => wellbeingProposals(plan), [plan]);
  const days = useMemo(() => new Set(dayDates), [dayDates]);
  const usable = proposals.filter((p) => days.has(p.date));
  const [picked, setPicked] = useState<Set<string>>(() => new Set(usable.filter((p) => p.kind !== "light_avoid").map((p) => p.id)));
  const [pending, start] = useTransition();
  const toggle = (p: WellbeingProposal) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(p.id)) n.delete(p.id);
      else n.add(p.id);
      return n;
    });
  const apply = () =>
    start(async () => {
      const items = usable.filter((p) => picked.has(p.id)).map((p) => ({ date: p.date, time: p.time, title: PROPOSAL_TITLE[p.kind], notes: proposalNote(p) }));
      const res = await addWellbeingStops(tripId, items);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.data.added === 1 ? "1 stop added to the itinerary" : `${res.data.added} stops added to the itinerary`);
      onClose();
    });
  const count = usable.filter((p) => picked.has(p.id)).length;
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("jetlag.card.addToItinerary")}
      description={t("jetlag.proposals.description")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button onClick={apply} disabled={pending || !count}>
            {pending && <Loader2 className="animate-spin" />} {count === 1 ? t("jetlag.jetlagCard.add1Stop") : t("jetlag.jetlagCard.addStops", { count })}
          </Button>
        </>
      }
    >
      {!usable.length ? (
        <p className="text-sm text-muted">{t("jetlag.proposals.noDays")}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {usable.map((p) => {
            const Icon = KIND_ICON[p.kind];
            return (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                  <Checkbox checked={picked.has(p.id)} onCheckedChange={() => toggle(p)} />
                  <Icon className="size-4 shrink-0 text-muted" aria-hidden />
                  <span className="flex-1 text-sm">
                    {tr("jetlag.proposals.short", { kind: p.kind })}
                    <span className="block text-xs text-muted tabular-nums">
                      {fmtDate(p.date, "EEE d MMM")} · {p.time}
                      {p.until ? `–${p.until}` : ""} {zoneCity(p.tz)}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {proposals.length > usable.length && <p className={cn("mt-3 text-xs text-muted")}>{tr("jetlag.proposals.outside", { count: proposals.length - usable.length })}</p>}
    </ResponsiveDialog>
  );
}
