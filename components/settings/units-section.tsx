"use client";
import { Ruler } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Prefs } from "@/lib/prefs";
import { formatDate, intlTag } from "@/lib/format";
import { NativeSelect } from "@/components/ui/input";
import { Segmented, SELECT_W, SettingRow, SettingsSection } from "./ui";
import { usePrefs } from "./use-prefs";

const SAMPLE = new Date(2026, 11, 8, 14, 20);

type DateFormat = Prefs["units"]["date"];
/** The pattern each choice writes; "auto" follows the interface language. */
const DATE_OPTIONS: { value: Exclude<DateFormat, "auto">; pattern: string }[] = [
  { value: "text", pattern: "d MMM yyyy" },
  { value: "dmy", pattern: "dd/MM/yyyy" },
  { value: "mdy", pattern: "MM/dd/yyyy" },
  { value: "ymd", pattern: "yyyy-MM-dd" },
];
const autoPattern = () => (intlTag() === "en" ? "d MMM yyyy" : "dd.MM.yyyy");
const patternOf = (v: DateFormat) => (v === "auto" ? autoPattern() : DATE_OPTIONS.find((o) => o.value === v)!.pattern);

/** Settings → Units & formats: used by the shared formatting module everywhere in the app. */
export function UnitsSection({ initial }: { initial: Prefs }) {
  const t = useTranslations("settings.units");
  const { prefs, save } = usePrefs(initial);
  const u = prefs.units;
  const set = <K extends keyof Prefs["units"]>(k: K, v: Prefs["units"][K]) => void save({ units: { [k]: v } }, { units: { [k]: u[k] } });
  const sampleNumber = new Intl.NumberFormat(intlTag() === "en" ? "en-US" : intlTag(), { maximumFractionDigits: 1 }).format(1234.5).replace(/[\u00A0\u202F]/g, " ");
  return (
    <SettingsSection id="units" icon={Ruler} title={t("title")} description={t("description")}>
      <SettingRow id="s-date-format" label={t("dateFormat")} htmlFor="s-date" hint={t("dateSample", { sample: formatDate(SAMPLE, patternOf(u.date)) })}>
        <NativeSelect id="s-date" value={u.date} className={SELECT_W} onChange={(e) => set("date", e.target.value as DateFormat)}>
          <option value="auto">{t("followLanguageSample", { sample: formatDate(SAMPLE, autoPattern()) })}</option>
          {DATE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {t("datePatternOption", { sample: formatDate(SAMPLE, o.pattern), pattern: o.pattern.toLowerCase().replace("mmm", "mon") })}
            </option>
          ))}
        </NativeSelect>
      </SettingRow>
      <SettingRow id="s-time-format" label={t("timeFormat")}>
        <Segmented label={t("timeFormat")} value={u.time} onChange={(v) => set("time", v)} options={[{ value: "24h", label: "14:20" }, { value: "12h", label: formatDate(SAMPLE, "h:mm a") }]} />
      </SettingRow>
      <SettingRow id="s-distance" label={t("distance")}>
        <Segmented label={t("distance")} value={u.distance} onChange={(v) => set("distance", v)} options={[{ value: "km", label: t("kilometres") }, { value: "mi", label: t("miles") }]} />
      </SettingRow>
      <SettingRow id="s-temperature" label={t("temperature")}>
        <Segmented label={t("temperature")} value={u.temperature} onChange={(v) => set("temperature", v)} options={[{ value: "c", label: "°C" }, { value: "f", label: "°F" }]} />
      </SettingRow>
      <SettingRow id="s-week-start" label={t("weekStart")} hint={t("weekStartHint")}>
        <Segmented label={t("weekStart")} value={String(u.weekStart) as "0" | "1"} onChange={(v) => set("weekStart", Number(v) as 0 | 1)} options={[{ value: "1", label: t("monday") }, { value: "0", label: t("sunday") }]} />
      </SettingRow>
      <SettingRow id="s-number-format" label={t("numberFormat")} hint={t("numberFormatHint")}>
        <Segmented
          label={t("numberFormat")}
          value={u.number}
          onChange={(v) => set("number", v)}
          options={[
            { value: "auto", label: t("followLanguageSample", { sample: sampleNumber }) },
            { value: "en", label: "1,234.5" },
            { value: "eu", label: "1 234,5" },
          ]}
        />
      </SettingRow>
    </SettingsSection>
  );
}
