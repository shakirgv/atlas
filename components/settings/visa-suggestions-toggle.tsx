"use client";
import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { setVisaSuggestions } from "@/actions/entry";
import { fmtDate } from "@/lib/dates";
import { SUGGESTION_PASSPORTS, SUGGESTION_SNAPSHOT_DATE } from "@/lib/visa-suggestions";
import { countryName } from "@/lib/countries";
import { Switch } from "@/components/ui/misc";
import { autosave, SettingRow } from "./ui";

/** Settings → Planning defaults: the unverified visa hints from the bundled open dataset, on or off. */
export function VisaSuggestionsToggle({ on, passportCountry }: { on: boolean; passportCountry: string | null }) {
  const t = useTranslations();
  const [value, setValue] = useOptimistic(on);
  const [, start] = useTransition();
  const covered = Boolean(passportCountry && SUGGESTION_PASSPORTS.includes(passportCountry.trim().toUpperCase()));
  const toggle = (next: boolean) =>
    start(async () => {
      setValue(next);
      await autosave(() => setVisaSuggestions(next), () => void setVisaSuggestions(!next));
    });
  return (
    <SettingRow
      id="s-visa-suggestions"
      label={t("settings.visaSuggestions.title")}
      hint={
        <>
          {t("settings.visaSuggestions.body", { date: fmtDate(SUGGESTION_SNAPSHOT_DATE) })}
          {!covered && ` ${t("settings.visaSuggestions.onlyFor", { countries: SUGGESTION_PASSPORTS.map((c) => countryName(c)).join(", ") })}`}
        </>
      }
    >
      <Switch checked={value} onCheckedChange={toggle} aria-label={t("settings.visaSuggestions.aria")} />
    </SettingRow>
  );
}
