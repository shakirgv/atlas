import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { getScope } from "@/lib/scope";
import { todayIso } from "@/lib/dates";
import { DISH_STATUSES, type DishStatus } from "@/lib/food";
import { aiFeatureOn } from "@/lib/server/ai-on";
import { dishViews, loadDishRows } from "@/lib/server/food";
import { FoodView } from "@/components/food/food-view";

export const metadata: Metadata = { get title() { return tr("food.title"); } };

/** "Suggest dishes with AI" waits for the model. */
export const maxDuration = 60;

export default async function FoodPage({ searchParams }: PageProps<"/food">) {
  const sp = await searchParams;
  const { supabase, scope } = await getScope();
  const today = todayIso();
  const [{ missing, rows }, aiOn, stops] = await Promise.all([
    loadDishRows(supabase),
    aiFeatureOn(supabase, "suggestions"),
    scope.tripIds.length ? supabase.from("trip_countries").select("country_code, arrive_date, depart_date").in("trip_id", scope.tripIds) : Promise.resolve({ data: [] }),
  ]);
  const { dishes, photos } = missing ? { dishes: [], photos: {} } : await dishViews(supabase, rows);
  // The must-try list opens on the country I'm in, else the next one.
  const dated = (stops.data ?? []).filter((s) => s.arrive_date);
  const here = dated.find((s) => s.arrive_date! <= today && (!s.depart_date || s.depart_date >= today));
  const next = dated.filter((s) => s.arrive_date! > today).sort((a, b) => a.arrive_date!.localeCompare(b.arrive_date!))[0];
  const country = typeof sp.country === "string" && /^[A-Za-z]{2}$/.test(sp.country) ? sp.country.toUpperCase() : null;
  const status = typeof sp.status === "string" && (DISH_STATUSES as readonly string[]).includes(sp.status) ? (sp.status as DishStatus) : null;
  return <FoodView data={{ missing, dishes, photos, aiOn, focusCountry: (here ?? next)?.country_code ?? null, initial: { country, status } }} />;
}
