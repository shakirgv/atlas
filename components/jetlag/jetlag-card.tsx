"use client";
import { useMemo, useState, useTransition } from "react";
import { CalendarPlus, Coffee, Loader2, MoonStar, Plane, Sun, SunDim } from "lucide-react";
import { toast } from "sonner";
import { addWellbeingStops } from "@/actions/itinerary";
import { fmtDate } from "@/lib/dates";
import { hhmm, PROPOSAL_TITLE, proposalNote, wellbeingProposals, type ProposalKind, type WellbeingProposal } from "@/lib/jetlag-legs";
import { JETLAG_DISCLAIMER } from "@/lib/jetlag";
import { localDate, plansFor, shiftBadge, type BlockKind, type FlightLeg, type JetLagPlan, type PlanDay, type PlanNote, type SleepProfile } from "@/lib/jetlag-plan";
import { wallTimeToUtc, zoneCity } from "@/lib/timezones";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, Segmented } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

type Plan = Extract<JetLagPlan, { kind: "plan" }>;

const BLOCK_STYLE: Record<BlockKind, { fill: string; label: string }> = {
  sleep: { fill: "#5A6B8C", label: "Sleep" },
  onboard_sleep: { fill: "#8E9BB8", label: "Sleep on board" },
  light_seek: { fill: "#F2A93B", label: "Seek daylight" },
  light_avoid: { fill: "var(--ink)", label: "Avoid bright light" },
  flight: { fill: "#4B7BA8", label: "Flight" },
};

const PHASE_LABEL: Record<PlanDay["phase"], string> = { pre: "Before", flight: "Flight day", post: "After" };

function noteText(n: PlanNote, plan: Plan): string {
  switch (n.code) {
    case "shift_earlier":
      return `Go to bed and get up ${n.minutes} min earlier than usual.`;
    case "shift_later":
      return `Go to bed and get up ${n.minutes} min later than usual.`;
    case "keep_routine":
      return "Keep your usual routine.";
    case "sleep_on_board":
      return `Sleep on board from ${hhmm(n.start, plan.chain.toTz)} to ${hhmm(n.end, plan.chain.toTz)} ${zoneCity(plan.chain.toTz)} time.`;
    case "stay_awake_on_board":
      return "Stay awake on board: it's daytime where you land.";
    case "local_schedule":
      return "Eat, sleep and go out on local time.";
    case "no_long_naps":
      return "Avoid naps over 30 min.";
    case "big_east_light":
      return "A big jump east: keep out of bright light for 3 hours after waking, then get daylight.";
  }
}

/**
 * Trip page → Jet lag: one plan per journey (out, between countries, home). General sleep, light and caffeine
 * timing only, never medication. "Add to itinerary" saves the ticked steps as Wellbeing stops, only on apply.
 */
export function JetLagCard({ tripId, legs, missing = [], sleep, dayDates }: { tripId: string; legs: FlightLeg[]; missing?: string[]; sleep: SleepProfile; dayDates: string[] }) {
  const plans = useMemo(() => plansFor(legs, sleep), [legs, sleep]);
  return (
    <section id="jetlag" className="card flex flex-col gap-4 p-4 sm:p-5" aria-labelledby="jetlag-title">
      <div className="flex items-center gap-2">
        <MoonStar className="size-5 text-accent" aria-hidden />
        <h2 id="jetlag-title" className="text-lg font-semibold">
          Jet lag
        </h2>
      </div>
      {missing.length > 0 && (
        <p className="rounded-lg bg-planned-soft px-3 py-2 text-sm">
          {missing.length === 1 ? `“${missing[0]}” needs` : `${missing.length} flights need`} both a departure and an arrival time to be planned.{" "}
          <a href="/bookings" className="font-medium text-accent">
            Open bookings
          </a>
        </p>
      )}
      {!plans.length ? (
        !missing.length && <p className="text-sm text-muted">Add flight bookings with departure and arrival times to see a jet lag plan.</p>
      ) : (
        plans.map((p) => (p.kind === "none" ? <NoAdjustment key={p.chain.legs[0]!.id} plan={p} /> : <PlanView key={p.chain.legs[0]!.id} plan={p} tripId={tripId} dayDates={dayDates} />))
      )}
      <p className="text-xs text-muted">{JETLAG_DISCLAIMER}</p>
    </section>
  );
}

function Route({ plan }: { plan: JetLagPlan }) {
  const b = shiftBadge(plan.shift);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-medium">
        {plan.chain.fromLabel || zoneCity(plan.chain.fromTz)} → {plan.chain.toLabel || zoneCity(plan.chain.toTz)}
      </span>
      <span className="text-sm text-muted">{fmtDate(localDate(plan.chain.depart, plan.chain.fromTz), "d MMM")}</span>
      <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2 text-xs font-medium tabular-nums">
        {b.direction === "none" ? "same time" : `${b.hours} ${b.direction}`}
      </span>
    </div>
  );
}

function NoAdjustment({ plan }: { plan: JetLagPlan }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <Route plan={plan} />
      <span className="inline-flex h-6 items-center rounded-full bg-visited-soft px-2 text-xs font-medium">No adjustment needed</span>
    </div>
  );
}

function PlanView({ plan, tripId, dayDates }: { plan: Plan; tripId: string; dayDates: string[] }) {
  const [axis, setAxis] = useState<"home" | "dest">("home");
  const [adding, setAdding] = useState(false);
  const axisTz = axis === "home" ? plan.chain.fromTz : plan.chain.toTz;
  const fromCity = zoneCity(plan.chain.fromTz);
  const toCity = zoneCity(plan.chain.toTz);
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Route plan={plan} />
        <Segmented
          size="sm"
          value={axis}
          onChange={setAxis}
          options={[
            { value: "home", label: `${fromCity} time` },
            { value: "dest", label: `${toCity} time` },
          ]}
        />
      </div>
      <Timeline plan={plan} axisTz={axisTz} />
      <Legend />
      <ol className="flex flex-col divide-y divide-border">
        {plan.days.map((d) => (
          <DayRow key={`${d.phase}${d.index}`} day={d} plan={plan} />
        ))}
      </ol>
      <Button variant="secondary" size="sm" className="self-start" onClick={() => setAdding(true)}>
        <CalendarPlus /> Add to itinerary
      </Button>
      {adding && <ProposalsDialog plan={plan} tripId={tripId} dayDates={dayDates} onClose={() => setAdding(false)} />}
    </div>
  );
}

function both(d: Date, plan: Plan) {
  const a = hhmm(d, plan.chain.fromTz);
  const b = hhmm(d, plan.chain.toTz);
  return `${a} ${zoneCity(plan.chain.fromTz)} · ${b} ${zoneCity(plan.chain.toTz)}`;
}

function DayRow({ day, plan }: { day: PlanDay; plan: Plan }) {
  const seek = day.blocks.filter((b) => b.kind === "light_seek");
  const avoid = day.blocks.filter((b) => b.kind === "light_avoid");
  return (
    <li className="flex flex-col gap-1 py-2.5 text-sm">
      <p className="font-medium">
        {PHASE_LABEL[day.phase]}
        {day.phase !== "flight" ? ` · day ${day.index}` : ""} <span className="font-normal text-muted">{fmtDate(day.date, "EEE d MMM")}</span>
      </p>
      {day.phase !== "flight" && (
        <p className="tabular-nums">
          <span className="text-muted">Wake</span> {both(day.wake, plan)} <span className="text-muted">· Bed</span> {both(day.bed, plan)}
        </p>
      )}
      {seek.map((b) => (
        <p key={`s${b.start.getTime()}`} className="flex items-center gap-1.5 tabular-nums">
          <Sun className="size-3.5 text-[#F2A93B]" aria-hidden /> Seek daylight {hhmm(b.start, day.tz)}–{hhmm(b.end, day.tz)} {zoneCity(day.tz)}
        </p>
      ))}
      {avoid.map((b) => (
        <p key={`a${b.start.getTime()}`} className="flex items-center gap-1.5 tabular-nums">
          <SunDim className="size-3.5 text-muted" aria-hidden /> Avoid bright light {hhmm(b.start, day.tz)}–{hhmm(b.end, day.tz)} {zoneCity(day.tz)}
        </p>
      ))}
      <p className="flex items-center gap-1.5 tabular-nums">
        <Coffee className="size-3.5 text-muted" aria-hidden /> Last coffee {both(day.caffeineCutoff, plan)}
      </p>
      {day.notes.map((n, i) => (
        <p key={i} className="text-muted">
          {noteText(n, plan)}
        </p>
      ))}
    </li>
  );
}

const ROW_H = 22;
const LABEL_W = 92;
const CHART_W = 640;

/** Days by 24 h in the chosen zone: sleep, light to seek and avoid, flights and the caffeine cutoff. */
function Timeline({ plan, axisTz }: { plan: Plan; axisTz: string }) {
  const rows = useMemo(() => {
    const dates = new Set<string>();
    for (const d of plan.days) {
      dates.add(localDate(d.wake, axisTz));
      dates.add(localDate(d.caffeineCutoff, axisTz));
    }
    return [...dates].sort();
  }, [plan, axisTz]);
  const blocks = plan.days.flatMap((d) => d.blocks);
  const cutoffs = plan.days.map((d) => d.caffeineCutoff);
  const hourW = (CHART_W - LABEL_W) / 24;
  const height = rows.length * ROW_H + 18;
  // Each row runs from midnight in the axis zone; a block is drawn in every row it touches.
  const startOf = (date: string) => wallTimeToUtc(`${date}T00:00`, axisTz);
  const x = (row: Date, t: Date) => LABEL_W + Math.min(24, Math.max(0, (t.getTime() - row.getTime()) / 3_600_000)) * hourW;
  return (
    <figure className="overflow-x-auto">
      <svg viewBox={`0 0 ${CHART_W} ${height}`} className="h-auto w-full min-w-[480px]" role="img" aria-label={`Jet lag plan by day, in ${zoneCity(axisTz)} time`}>
        {[0, 6, 12, 18, 24].map((h) => (
          <g key={h}>
            <line x1={LABEL_W + h * hourW} x2={LABEL_W + h * hourW} y1={0} y2={rows.length * ROW_H} stroke="var(--border)" />
            <text x={LABEL_W + h * hourW} y={rows.length * ROW_H + 13} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"} className="fill-[var(--muted)] text-[10px]">
              {String(h).padStart(2, "0")}:00
            </text>
          </g>
        ))}
        {rows.map((date, i) => {
          const row = startOf(date);
          const end = new Date(row.getTime() + 24 * 3_600_000);
          const y = i * ROW_H;
          return (
            <g key={date}>
              <text x={0} y={y + ROW_H / 2 + 4} className="fill-[var(--muted)] text-[11px]">
                {fmtDate(date, "EEE d MMM")}
              </text>
              <rect x={LABEL_W} y={y + 3} width={CHART_W - LABEL_W} height={ROW_H - 6} rx={3} fill="var(--surface-2)" />
              {blocks
                .filter((b) => b.end > row && b.start < end)
                .map((b, j) => {
                  const x1 = x(row, b.start);
                  const x2 = x(row, b.end);
                  const s = BLOCK_STYLE[b.kind];
                  const thin = b.kind === "light_seek" || b.kind === "light_avoid";
                  return <rect key={j} x={x1} y={thin ? y + ROW_H - 9 : y + 3} width={Math.max(1, x2 - x1)} height={thin ? 6 : ROW_H - 12} rx={2} fill={s.fill} opacity={b.kind === "light_avoid" ? 0.55 : 0.9} />;
                })}
              {cutoffs
                .filter((c) => c >= row && c < end)
                .map((c) => (
                  <line key={c.getTime()} x1={x(row, c)} x2={x(row, c)} y1={y + 2} y2={y + ROW_H - 2} stroke="var(--danger)" strokeWidth={2} />
                ))}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

function Legend() {
  const items: { key: string; label: string; swatch: React.ReactNode }[] = [
    ...(["sleep", "onboard_sleep", "flight", "light_seek", "light_avoid"] as BlockKind[]).map((k) => ({
      key: k,
      label: BLOCK_STYLE[k].label,
      swatch: <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: BLOCK_STYLE[k].fill, opacity: k === "light_avoid" ? 0.55 : 0.9 }} />,
    })),
    { key: "caffeine", label: "Last coffee", swatch: <span className="inline-block h-3 w-0.5 bg-danger" /> },
  ];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legend">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-1.5">
          {i.swatch}
          {i.label}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <Plane className="size-3" aria-hidden /> Times in the zone you are in that day
      </li>
    </ul>
  );
}

const KIND_ICON: Record<ProposalKind, typeof Sun> = { light_seek: Sun, light_avoid: SunDim, caffeine: Coffee, bed: MoonStar };

function ProposalsDialog({ plan, tripId, dayDates, onClose }: { plan: Plan; tripId: string; dayDates: string[]; onClose: () => void }) {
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
      title="Add to itinerary"
      description="Ticked steps become Wellbeing stops on the trip's days. Nothing is saved until you add them."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={pending || !count}>
            {pending && <Loader2 className="animate-spin" />} {count === 1 ? "Add 1 stop" : `Add ${count} stops`}
          </Button>
        </>
      }
    >
      {!usable.length ? (
        <p className="text-sm text-muted">None of these dates has an itinerary day yet. Create the trip&apos;s days in the itinerary first.</p>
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
                    {PROPOSAL_TITLE[p.kind].replace("Jet lag · ", "")}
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
      {proposals.length > usable.length && <p className={cn("mt-3 text-xs text-muted")}>{proposals.length - usable.length} steps fall on days before or after the trip&apos;s itinerary and are only shown here.</p>}
    </ResponsiveDialog>
  );
}
