import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import Link from "next/link";
import { ArrowRight, Goal, Languages } from "lucide-react";
import { goalPlan } from "@/lib/language/learn";
import { hasAlphabet } from "@/lib/language/alphabets";
import type { LanguageSummary } from "@/lib/language/types";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";


export type DashboardLanguage = Pick<LanguageSummary, "code" | "name" | "learned" | "phraseCount" | "dueToday" | "newAvailable" | "minutesToday" | "goal"> & { goalMinutes: number };

/** Done for the day: the daily minutes are reached, or nothing is left to review after a session. */
export function doneForToday(l: DashboardLanguage) {
  return l.minutesToday >= l.goalMinutes || (l.minutesToday > 0 && l.dueToday === 0 && l.newAvailable === 0);
}

/** "5 min of Russian today · 12 cards due", with the trip goal's daily plan. Hidden once done for the day. */
export function LanguageGoalCards({ items, today }: { items: DashboardLanguage[]; today: string }) {
  const t = useTranslations();
  // Only languages with something to study today, nearest trip first; at most two cards, the rest as one link.
  const all = items
    .filter((l) => l.goal && !doneForToday(l) && l.dueToday + l.newAvailable > 0)
    .sort((a, b) => b.dueToday - a.dueToday || a.goal!.departure.localeCompare(b.goal!.departure));
  if (!all.length) return null;
  const open = all.slice(0, MAX_CARDS);
  const rest = all.length - open.length;
  return (
    <div className="space-y-2">
    <div className={cn("grid gap-4", open.length > 1 && "md:grid-cols-2")}>
      {open.map((l) => {
        const g = l.goal!;
        const plan = goalPlan({ target: g.target, learned: l.learned, today, startedOn: g.startedOn, departure: g.departure });
        const cards = l.dueToday + l.newAvailable;
        return (
          <Link key={l.code} href={`/language/${l.code}?tab=cards`} className="card card-hover flex items-center gap-4 p-5" aria-label={t("dashboard.languageCard.practise", { language: l.name })}>
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft">
              <Languages className="size-6 text-accent" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-semibold leading-tight">
                {tr(l.dueToday ? "dashboard.languageCard.cardsDue" : "dashboard.languageCard.cardsToLearn", { minutes: Math.max(1, l.goalMinutes - l.minutesToday), language: l.name, cards })}
              </span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
                <Goal className="size-3.5" /> {t("language.print.title", { language: g.target })}{" "}
                {tr("dashboard.languageCard.before", { alphabet: hasAlphabet(l.code) ? "yes" : "no", date: fmtDate(g.departure, "d MMM"), trip: g.tripTitle })} · {plan.learned}/{plan.target} ·{" "}
                <span className={cn(plan.status === "behind" ? "text-[#b57a14] dark:text-planned" : "text-visited")}>{plan.status === "behind" ? t("dashboard.languageCard.behind") : t("dashboard.languageCard.onTrack")}</span>
                {plan.perDay > 0 && <> · {t("dashboard.languageCard.plan", { count: plan.perDay })}</>}
              </span>
            </span>
            <ArrowRight className="size-5 shrink-0 text-muted" />
          </Link>
        );
      })}
    </div>
      {rest > 0 && (
        <Link href="/language" className="inline-flex items-center gap-1 text-sm text-muted hover:text-accent">
          {tr("dashboard.languageCard.moreLanguages", { count: rest })} <ArrowRight className="size-3.5" />
        </Link>
      )}
    </div>
  );
}

const MAX_CARDS = 2;
