"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Flame, Goal, Languages, Layers, Plus, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { addLanguage, updateLanguage } from "@/actions/language";
import { LANGUAGE_CATALOG } from "@/lib/language/catalog";
import { goalPlan } from "@/lib/language/learn";
import { hasAlphabet } from "@/lib/language/alphabets";
import type { LanguageSummary } from "@/lib/language/types";
import { countdownLabel, fmtDate } from "@/lib/dates";
import { cn, pluralize } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Progress } from "@/components/ui/misc";
import { EmptyState } from "@/components/common/empty-state";

export function GoalCard({ l, today }: { l: LanguageSummary; today: string }) {
  if (!l.goal) return null;
  const plan = goalPlan({ target: l.goal.target, learned: l.learned, today, startedOn: l.goal.startedOn, departure: l.goal.departure });
  const alpha = hasAlphabet(l.code) ? Object.values(l.alphabet_progress).filter((p) => p.mastered).length : null;
  return (
    <section className="card flex flex-col gap-3 p-5" aria-label={`${l.name} goal`}>
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <Goal className="size-5 text-accent" /> Learn {l.goal.target} phrases{alpha !== null ? " + the alphabet" : ""} before {fmtDate(l.goal.departure, "d MMM")}
      </h3>
      <p className="text-sm text-muted">
        {l.name} for {l.goal.tripTitle} · {plan.daysLeft} {pluralize(plan.daysLeft, "day")} left
      </p>
      <Progress value={(Math.min(plan.learned, plan.target) / plan.target) * 100} color={plan.status === "behind" ? "var(--planned)" : "var(--visited)"} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span>
          {plan.learned}/{plan.target} phrases
        </span>
        {alpha !== null && <span>{alpha} letters mastered</span>}
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", plan.status === "behind" ? "bg-planned-soft" : "bg-visited-soft")}>{plan.status === "done" ? "Done" : plan.status === "behind" ? "Behind" : "On track"}</span>
      </div>
      {plan.status !== "done" && (
        <p className="text-sm">
          Plan: <span className="font-semibold">{plan.perDay} new phrases a day</span>
          {l.phraseCount < plan.target ? ` · add ${plan.target - l.phraseCount} more phrases to the phrasebook first` : ""}
        </p>
      )}
      <Button size="sm" asChild className="self-start">
        <Link href={`/language/${l.code}?tab=cards`}>Practise now</Link>
      </Button>
    </section>
  );
}

function LanguageCard({ l, today }: { l: LanguageSummary; today: string }) {
  const plan = l.goal ? goalPlan({ target: l.goal.target, learned: l.learned, today, startedOn: l.goal.startedOn, departure: l.goal.departure }) : null;
  return (
    <Link href={`/language/${l.code}`} className="card flex flex-col gap-3 p-5 transition-colors hover:border-ink/20">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{l.name}</h2>
          <p className="text-xs text-muted">
            {l.code} · {l.script}
          </p>
        </div>
        {l.streak > 0 && (
          <span className="flex items-center gap-1 text-sm font-medium" title="Days in a row with a review session">
            <Flame className="size-4 text-planned" /> {l.streak}
          </span>
        )}
      </div>
      {l.trips.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-sm">
          {l.trips.map((t) => (
            <li key={t.id}>
              {t.title} · <span className="text-muted">{countdownLabel(t.start)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span>{pluralize(l.phraseCount, "phrase")}</span>
        <span className={cn(l.dueToday > 0 && "font-medium text-ink")}>{l.dueToday} due today</span>
        {l.newAvailable > 0 && <span>{l.newAvailable} new</span>}
      </div>
      {plan && (
        <div className="flex items-center gap-2 text-xs text-muted">
          <Progress value={(Math.min(plan.learned, plan.target) / plan.target) * 100} className="flex-1" />
          {plan.learned}/{plan.target}
        </div>
      )}
    </Link>
  );
}

export function LanguageOverview({ languages, today }: { languages: LanguageSummary[]; today: string }) {
  const router = useRouter();
  const [pick, setPick] = useState("");
  const [pending, start] = useTransition();
  const tripLangs = languages.filter((l) => l.trips.length);
  const others = languages.filter((l) => !l.trips.length);
  const goals = tripLangs.filter((l) => l.goal);
  const available = LANGUAGE_CATALOG.filter((c) => !languages.some((l) => l.code === c.code));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Language to add" className="w-auto">
          <option value="">Add a language…</option>
          {available.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <Button
          disabled={!pick || pending}
          onClick={() =>
            start(async () => {
              const r = await addLanguage(pick);
              if (!r.ok) return void toast.error(r.error);
              router.push(`/language/${pick}`);
            })
          }
        >
          <Plus /> Add
        </Button>
        <Button variant="ghost" asChild className="ml-auto">
          <Link href="/settings#language">
            <Settings2 /> Language settings
          </Link>
        </Button>
      </div>

      {goals.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {goals.map((l) => (
            <GoalCard key={l.code} l={l} today={today} />
          ))}
        </div>
      )}

      {languages.length === 0 ? (
        <EmptyState icon={Languages} title="No languages yet" description="Languages of your upcoming trips appear here on their own. You can also add one above." />
      ) : (
        <>
          {tripLangs.length > 0 && (
            <section aria-label="For your upcoming trips" className="flex flex-col gap-3">
              <h2 className="eyebrow">For your upcoming trips</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {tripLangs.map((l) => (
                  <LanguageCard key={l.code} l={l} today={today} />
                ))}
              </div>
            </section>
          )}
          {others.length > 0 && (
            <section aria-label="Other languages" className="flex flex-col gap-3">
              <h2 className="eyebrow">Other languages</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {others.map((l) => (
                  <LanguageCard key={l.code} l={l} today={today} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {tripLangs.some((l) => !l.known) && (
        <p className="flex items-center gap-2 text-xs text-muted">
          <Layers className="size-3.5" /> Already speak one of these?{" "}
          {tripLangs
            .filter((l) => !l.known && l.goal)
            .map((l) => (
              <button key={l.code} type="button" className="underline hover:text-ink" onClick={() => start(async () => void (await updateLanguage(l.code, { known: true }), router.refresh()))}>
                I know {l.name}
              </button>
            ))}
        </p>
      )}
    </div>
  );
}
