"use client";
import { Ruler } from "lucide-react";
import { format } from "date-fns";
import type { Prefs } from "@/lib/prefs";
import { NativeSelect } from "@/components/ui/input";
import { Segmented, SELECT_W, SettingRow, SettingsSection } from "./ui";
import { usePrefs } from "./use-prefs";

const SAMPLE = new Date(2026, 11, 8, 14, 20);

const DATE_OPTIONS: { value: Prefs["units"]["date"]; pattern: string }[] = [
  { value: "text", pattern: "d MMM yyyy" },
  { value: "dmy", pattern: "dd/MM/yyyy" },
  { value: "mdy", pattern: "MM/dd/yyyy" },
  { value: "ymd", pattern: "yyyy-MM-dd" },
];

/** Settings → Units & formats: used by the shared formatting module everywhere in the app. */
export function UnitsSection({ initial }: { initial: Prefs }) {
  const { prefs, save } = usePrefs(initial);
  const u = prefs.units;
  const set = <K extends keyof Prefs["units"]>(k: K, v: Prefs["units"][K]) => void save({ units: { [k]: v } }, { units: { [k]: u[k] } });
  return (
    <SettingsSection id="units" icon={Ruler} title="Units & formats" description="How dates, times, distances, temperatures and numbers read across Atlas.">
      <SettingRow id="s-date-format" label="Date format" htmlFor="s-date" hint={`8 December 2026 reads as ${format(SAMPLE, DATE_OPTIONS.find((o) => o.value === u.date)!.pattern)}.`}>
        <NativeSelect id="s-date" value={u.date} className={SELECT_W} onChange={(e) => set("date", e.target.value as Prefs["units"]["date"])}>
          {DATE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {format(SAMPLE, o.pattern)} ({o.pattern.toLowerCase().replace("mmm", "mon")})
            </option>
          ))}
        </NativeSelect>
      </SettingRow>
      <SettingRow id="s-time-format" label="Time format">
        <Segmented label="Time format" value={u.time} onChange={(v) => set("time", v)} options={[{ value: "24h", label: "14:20" }, { value: "12h", label: "2:20 PM" }]} />
      </SettingRow>
      <SettingRow id="s-distance" label="Distance">
        <Segmented label="Distance" value={u.distance} onChange={(v) => set("distance", v)} options={[{ value: "km", label: "Kilometres" }, { value: "mi", label: "Miles" }]} />
      </SettingRow>
      <SettingRow id="s-temperature" label="Temperature">
        <Segmented label="Temperature" value={u.temperature} onChange={(v) => set("temperature", v)} options={[{ value: "c", label: "°C" }, { value: "f", label: "°F" }]} />
      </SettingRow>
      <SettingRow id="s-week-start" label="Week starts on" hint="Calendars and date pickers.">
        <Segmented label="Week starts on" value={String(u.weekStart) as "0" | "1"} onChange={(v) => set("weekStart", Number(v) as 0 | 1)} options={[{ value: "1", label: "Monday" }, { value: "0", label: "Sunday" }]} />
      </SettingRow>
      <SettingRow id="s-number-format" label="Number format" hint="Amounts and numbers. Currency symbols stay as they are.">
        <Segmented label="Number format" value={u.number} onChange={(v) => set("number", v)} options={[{ value: "en", label: "1,234.5" }, { value: "eu", label: "1 234,5" }]} />
      </SettingRow>
    </SettingsSection>
  );
}
