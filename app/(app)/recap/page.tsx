import { redirect } from "next/navigation";
import { todayIso } from "@/lib/dates";
import { defaultRecapYear } from "@/lib/recap";
import { getScope } from "@/lib/scope";
import { loadRecapYears } from "@/lib/server/recap";

/** The recap of the latest travelled year, or of this year's plans when nothing has been travelled yet. */
export default async function RecapIndex() {
  const { supabase, scope } = await getScope();
  const today = todayIso();
  const years = await loadRecapYears(supabase, scope.trips.filter((t) => !t.is_sample), today);
  redirect(`/recap/${defaultRecapYear(years, today) ?? today.slice(0, 4)}`);
}
