"use client";
import { CalendarCog } from "lucide-react";
import { updateSettings } from "@/actions/settings";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { PLACE_CATEGORIES } from "@/lib/types";
import { DEFAULT_PREFS, type Prefs } from "@/lib/prefs";
import { formatDuration } from "@/lib/place-visit";
import { Switch } from "@/components/ui/misc";
import { BlurField, Collapsible, NUMBER_W, SettingRow, SettingsSection, SettingsSubheading } from "./ui";
import { usePrefs } from "./use-prefs";
import { VisaSuggestionsToggle } from "./visa-suggestions-toggle";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const wholeIn = (min: number, max: number, unit: string) => (v: string) => (/^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max ? null : `A whole number of ${unit}, ${min}–${max}`);

/** Settings → Planning defaults: values the planner, packing, visas and memories start from. */
export function PlanningSection({ initial, margin, visaOn, passportCountry }: { initial: Prefs; margin: number; visaOn: boolean; passportCountry: string | null }) {
  const { prefs, save, commit } = usePrefs(initial);
  const p = prefs.planning;
  const planning = (patch: Partial<Prefs["planning"]>) => commit({ planning: patch });
  const categories = PLACE_CATEGORIES.filter((c) => c !== "stay" && c !== "transport");

  return (
    <SettingsSection id="planning" icon={CalendarCog} title="Planning defaults" description="What new trips, stops, packing and visas start from. Anything you set on a trip wins.">
      <SettingsSubheading first>Money</SettingsSubheading>
      <SettingRow id="s-cash-margin" label="Cash margin (%)" htmlFor="s-margin" hint="The cash plan suggests bringing this much more than your cash estimates add up to.">
        <BlurField id="s-margin" inputMode="decimal" value={String(margin)} className={NUMBER_W} validate={(v) => (/^\d+(\.\d+)?$/.test(v.trim()) && Number(v) <= 50 ? null : "0–50%")} onCommit={(v) => updateSettings({ exchange_margin: v })} />
      </SettingRow>

      <SettingsSubheading>Trips and stays</SettingsSubheading>
      <SettingRow id="s-dream-trips" label="Show dream trips by default" hint="Dream trips appear in the trip lists and switcher without turning them on each time.">
        <Switch checked={p.showDreamTrips} onCheckedChange={(v) => void save({ planning: { showDreamTrips: v } }, { planning: { showDreamTrips: !v } })} aria-label="Show dream trips by default" />
      </SettingRow>
      <SettingRow id="s-check-times" label="Default check-in and check-out" hint="Used for new stays and accommodation bookings without a time.">
        <div className="flex items-start gap-2">
          <BlurField id="s-check-in" type="time" aria-label="Default check-in time" value={p.checkIn} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : "Use HH:MM")} onCommit={(v) => planning({ checkIn: v })} />
          <BlurField id="s-check-out" type="time" aria-label="Default check-out time" value={p.checkOut} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : "Use HH:MM")} onCommit={(v) => planning({ checkOut: v })} />
        </div>
      </SettingRow>
      <SettingRow id="s-visit-durations" full label="Default visit durations" hint="How long the planner reserves for a place of each kind when the place has no time of its own.">
        <Collapsible id="visit-durations" title="Durations by category" summary={categories.map((c) => `${PLACE_CATEGORY_META[c].label} ${formatDuration(p.visitMinutes[c] ?? 60)}`).slice(0, 3).join(" · ") + " …"}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {categories.map((c) => {
              const M = PLACE_CATEGORY_META[c];
              return (
                <li key={c} className="flex items-center justify-between gap-3 text-sm">
                  <label htmlFor={`s-visit-${c}`} className="flex items-center gap-2">
                    <M.icon className="size-4 text-muted" /> {M.label}
                  </label>
                  <span className="flex items-center gap-1.5">
                    <BlurField id={`s-visit-${c}`} inputMode="numeric" value={String(p.visitMinutes[c] ?? DEFAULT_PREFS.planning.visitMinutes[c] ?? 60)} className="w-[88px]" validate={wholeIn(5, 1440, "minutes")} onCommit={(v) => planning({ visitMinutes: { ...p.visitMinutes, [c]: Number(v) } })} />
                    <span className="text-xs text-muted">min</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Collapsible>
      </SettingRow>

      <SettingsSubheading>Reminders</SettingsSubheading>
      <SettingRow id="s-memory-prompt" label="Daily memory prompt" hint="During a trip, a gentle nudge to write down the day. Off hides it.">
        <div className="flex items-center gap-2">
          {p.memoryPromptTime !== null ? <BlurField id="s-memory-time" type="time" aria-label="Memory prompt time" value={p.memoryPromptTime} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : "Use HH:MM")} onCommit={(v) => planning({ memoryPromptTime: v })} /> : null}
          <Switch checked={p.memoryPromptTime !== null} onCheckedChange={(v) => void save({ planning: { memoryPromptTime: v ? "19:00" : null } }, { planning: { memoryPromptTime: p.memoryPromptTime } })} aria-label="Daily memory prompt" />
        </div>
      </SettingRow>
      <SettingRow id="s-packing-days" label="Start packing reminder" htmlFor="s-packing" hint="Days before a trip starts. 0 turns the reminder off.">
        <span className="flex items-center gap-1.5">
          <BlurField id="s-packing" inputMode="numeric" value={String(p.packingDays)} className="w-[88px]" validate={wholeIn(0, 30, "days")} onCommit={(v) => planning({ packingDays: Number(v) })} />
          <span className="text-xs text-muted">days</span>
        </span>
      </SettingRow>
      <SettingRow id="s-visa-buffer" label="Visa “apply by” buffer" htmlFor="s-visa-buf" hint="Apply-by dates are this many days before the processing time runs out.">
        <span className="flex items-center gap-1.5">
          <BlurField id="s-visa-buf" inputMode="numeric" value={String(p.visaBufferDays)} className="w-[88px]" validate={wholeIn(0, 90, "days")} onCommit={(v) => planning({ visaBufferDays: Number(v) })} />
          <span className="text-xs text-muted">days</span>
        </span>
      </SettingRow>
      <VisaSuggestionsToggle on={visaOn} passportCountry={passportCountry} />
    </SettingsSection>
  );
}
