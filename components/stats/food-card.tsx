"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Heart, UtensilsCrossed } from "lucide-react";
import { countryFlag, countryName } from "@/lib/countries";
import { foodStats, type StatsDish } from "@/lib/food";
import type { YearFilter } from "@/lib/stats";

/** Stats → Food: dishes tried, cuisines tasted and the 5-star favorites, for the year in view. */
export function FoodCard({ dishes, year }: { dishes: StatsDish[]; year: YearFilter }) {
  const t = useTranslations();
  const s = foodStats(dishes, year);
  return (
    <section className="card p-5" aria-label={t("achievements.groups.food")}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <UtensilsCrossed className="size-5 text-accent" /> {t("achievements.groups.food")}
        </h2>
        <Link href="/food" className="text-sm font-medium text-accent hover:underline">
          {t("food.openFoodLogArrow")}
        </Link>
      </div>
      {s.tried === 0 ? (
        <p className="text-sm text-muted">{year === "all" ? t("food.stats.emptyAll") : t("food.stats.emptyYear", { year })}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-3 gap-3">
            <div>
              <dt className="text-xs text-muted">{t("food.stats.dishesTried")}</dt>
              <dd className="num font-display text-3xl font-semibold">{s.tried}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t("food.stats.cuisinesTasted")}</dt>
              <dd className="num font-display text-3xl font-semibold">{s.cuisines.length}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">{t("food.stats.favorites")}</dt>
              <dd className="num font-display text-3xl font-semibold">{s.favorites.length}</dd>
            </div>
          </dl>
          <p className="flex flex-wrap gap-1 text-xl leading-none" aria-label={t("food.stats.cuisinesList", { list: s.cuisines.map(countryName).join(", ") })}>
            {s.cuisines.map((c) => (
              <span key={c} title={countryName(c)} aria-hidden>
                {countryFlag(c)}
              </span>
            ))}
          </p>
          {s.favorites.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted">
                <Heart className="size-3.5 text-planned" aria-hidden /> {t("food.stats.ratedFive")}
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {s.favorites.slice(0, 8).map((d) => (
                  <li key={d.id} className="rounded-full bg-surface-2 px-2.5 py-1 text-sm">
                    {countryFlag(d.code)} {d.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
