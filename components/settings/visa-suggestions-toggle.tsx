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
          Grey hints on Visas &amp; entry from the open passport-index dataset (MIT licence, data from {fmtDate(SUGGESTION_SNAPSHOT_DATE)}). Never saved as verified and never counted as Ready.
          {!covered && ` Available for a ${SUGGESTION_PASSPORTS.map((c) => countryName(c)).join(", ")} passport only.`}
        </>
      }
    >
      <Switch checked={value} onCheckedChange={toggle} aria-label={t("settings.visaSuggestions.aria")} />
    </SettingRow>
  );
}
