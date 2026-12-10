"use client";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setVisaSuggestions } from "@/actions/entry";
import { fmtDate } from "@/lib/dates";
import { SUGGESTION_PASSPORTS, SUGGESTION_SNAPSHOT_DATE } from "@/lib/visa-suggestions";
import { countryName } from "@/lib/countries";
import { Switch } from "@/components/ui/misc";

/** Settings → Home & passport: the unverified visa hints from the bundled open dataset, on or off. */
export function VisaSuggestionsToggle({ on, passportCountry }: { on: boolean; passportCountry: string | null }) {
  const [value, setValue] = useOptimistic(on);
  const [, start] = useTransition();
  const covered = Boolean(passportCountry && SUGGESTION_PASSPORTS.includes(passportCountry.trim().toUpperCase()));
  const toggle = (next: boolean) =>
    start(async () => {
      setValue(next);
      const res = await setVisaSuggestions(next);
      if (!res.ok) toast.error(res.error);
    });
  return (
    <label className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
      <span>
        Visa suggestions (unverified)
        <span className="block text-xs text-muted">
          Grey hints on Visas &amp; entry from the open passport-index dataset (MIT licence, data from {fmtDate(SUGGESTION_SNAPSHOT_DATE)}). Never saved as verified and never counted as Ready.
          {!covered && ` Available for a ${SUGGESTION_PASSPORTS.map((c) => countryName(c)).join(", ")} passport only.`}
        </span>
      </span>
      <Switch checked={value} onCheckedChange={toggle} aria-label="Show unverified visa suggestions" />
    </label>
  );
}
