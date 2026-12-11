"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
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
const wholeIn = (min: number, max: number, unit: string) => (v: string) => (/^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max ? null : tr("settings.planningSection.wholeNumber", { unit, min, max }));

/** Settings → Planning defaults: values the planner, packing, visas and memories start from. */
export function PlanningSection({ initial, margin, visaOn, passportCountry }: { initial: Prefs; margin: number; visaOn: boolean; passportCountry: string | null }) {
  const t = useTranslations();
  const { prefs, save, commit } = usePrefs(initial);
  const p = prefs.planning;
  const planning = (patch: Partial<Prefs["planning"]>) => commit({ planning: patch });
  const categories = PLACE_CATEGORIES.filter((c) => c !== "stay" && c !== "transport");

  return (
    <SettingsSection id="planning" icon={CalendarCog} title={t("settings.planning.title")} description={t("settings.planning.description")}>
      <SettingsSubheading first>{t("settings.planning.money")}</SettingsSubheading>
      <SettingRow id="s-cash-margin" label={t("settings.cashMargin")} htmlFor="s-margin" hint={t("settings.cashMarginHint")}>
        <BlurField id="s-margin" inputMode="decimal" value={String(margin)} className={NUMBER_W} validate={(v) => (/^\d+(\.\d+)?$/.test(v.trim()) && Number(v) <= 50 ? null : "0–50%")} onCommit={(v) => updateSettings({ exchange_margin: v })} />
      </SettingRow>

      <SettingsSubheading>{t("settings.planning.tripsAndStays")}</SettingsSubheading>
      <SettingRow id="s-dream-trips" label={t("settings.planning.showDreamTrips")} hint={t("settings.planning.showDreamTripsHint")}>
        <Switch checked={p.showDreamTrips} onCheckedChange={(v) => void save({ planning: { showDreamTrips: v } }, { planning: { showDreamTrips: !v } })} aria-label={t("settings.planning.showDreamTrips")} />
      </SettingRow>
      <SettingRow id="s-check-times" label={t("settings.planning.checkTimes")} hint={t("settings.planning.checkTimesHint")}>
        <div className="flex items-start gap-2">
          <BlurField id="s-check-in" type="time" aria-label={t("settings.planning.checkIn")} value={p.checkIn} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : t("validation.timeFormat"))} onCommit={(v) => planning({ checkIn: v })} />
          <BlurField id="s-check-out" type="time" aria-label={t("settings.planning.checkOut")} value={p.checkOut} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : t("validation.timeFormat"))} onCommit={(v) => planning({ checkOut: v })} />
        </div>
      </SettingRow>
      <SettingRow id="s-visit-durations" full label={t("settings.planning.visitDurations")} hint={t("settings.planning.visitDurationsHint")}>
        <Collapsible id="visit-durations" title={t("settings.planning.durationsByCategory")} summary={categories.map((c) => `${PLACE_CATEGORY_META[c].label} ${formatDuration(p.visitMinutes[c] ?? 60)}`).slice(0, 3).join(" · ") + " …"}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {categories.map((c) => {
              const M = PLACE_CATEGORY_META[c];
              return (
                <li key={c} className="flex items-center justify-between gap-3 text-sm">
                  <label htmlFor={`s-visit-${c}`} className="flex items-center gap-2">
                    <M.icon className="size-4 text-muted" /> {M.label}
                  </label>
                  <span className="flex items-center gap-1.5">
                    <BlurField id={`s-visit-${c}`} inputMode="numeric" value={String(p.visitMinutes[c] ?? DEFAULT_PREFS.planning.visitMinutes[c] ?? 60)} className="w-[88px]" validate={wholeIn(5, 1440, t("settings.planningSection.unitMinutes"))} onCommit={(v) => planning({ visitMinutes: { ...p.visitMinutes, [c]: Number(v) } })} />
                    <span className="text-xs text-muted">{t("settings.planningSection.minShort")}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Collapsible>
      </SettingRow>

      <SettingsSubheading>{t("settings.planning.reminders")}</SettingsSubheading>
      <SettingRow id="s-memory-prompt" label={t("settings.planning.memoryPrompt")} hint={t("settings.planning.memoryPromptHint")}>
        <div className="flex items-center gap-2">
          {p.memoryPromptTime !== null ? <BlurField id="s-memory-time" type="time" aria-label={t("settings.planning.memoryPromptTime")} value={p.memoryPromptTime} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : t("validation.timeFormat"))} onCommit={(v) => planning({ memoryPromptTime: v })} /> : null}
          <Switch checked={p.memoryPromptTime !== null} onCheckedChange={(v) => void save({ planning: { memoryPromptTime: v ? "19:00" : null } }, { planning: { memoryPromptTime: p.memoryPromptTime } })} aria-label={t("settings.planning.memoryPrompt")} />
        </div>
      </SettingRow>
      <SettingRow id="s-packing-days" label={t("settings.planning.packingDays")} htmlFor="s-packing" hint={t("settings.planning.packingDaysHint")}>
        <span className="flex items-center gap-1.5">
          <BlurField id="s-packing" inputMode="numeric" value={String(p.packingDays)} className="w-[88px]" validate={wholeIn(0, 30, t("settings.planningSection.unitDays"))} onCommit={(v) => planning({ packingDays: Number(v) })} />
          <span className="text-xs text-muted">{t("settings.planningSection.unitDays")}</span>
        </span>
      </SettingRow>
      <SettingRow id="s-visa-buffer" label={t("settings.planning.visaBuffer")} htmlFor="s-visa-buf" hint={t("settings.planning.visaBufferHint")}>
        <span className="flex items-center gap-1.5">
          <BlurField id="s-visa-buf" inputMode="numeric" value={String(p.visaBufferDays)} className="w-[88px]" validate={wholeIn(0, 90, t("settings.planningSection.unitDays"))} onCommit={(v) => planning({ visaBufferDays: Number(v) })} />
          <span className="text-xs text-muted">{t("settings.planningSection.unitDays")}</span>
        </span>
      </SettingRow>
      <VisaSuggestionsToggle on={visaOn} passportCountry={passportCountry} />
    </SettingsSection>
  );
}
