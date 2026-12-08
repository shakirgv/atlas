"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Flame, Goal, Languages, Layers, Plus, Settings2 } from "lucide-react";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
        {l.name} for {l.goal.tripTitle} Â· {plan.daysLeft} {pluralize(plan.daysLeft, "day")} left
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
          {l.phraseCount < plan.target ? ` Â· add ${plan.target - l.phraseCount} more phrases to the phrasebook first` : ""}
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
            {l.code} Â· {l.script}
          </p>
        </div>
        {l.streak > 0 && (
          <span className="flex items-center gap-1 text-sm font-medium" title="Days in a row with a review session">
            <Flame className="size-4 text-planned" /> {l.streak}
          </span>
        )}
      </div>
      {l.trips.length > 0 && (
        <p className="text-sm">
          {l.trips[0].title} Â· <span className="text-muted">{countdownLabel(l.trips[0].start)}</span>
          {l.trips.length > 1 && <span className="text-muted"> Â· +{l.trips.length - 1} more</span>}
        </p>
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
  const [showAll, setShowAll] = useState(false);
  // A multi-country trip can add dozens of languages: show only the soonest goals, the rest live on their cards.
  const goals = tripLangs.filter((l) => l.goal && l.learned < l.goal.target).slice(0, 2);
  const visibleTrip = showAll ? tripLangs : tripLangs.slice(0, 9);
  const unknown = tripLangs.filter((l) => !l.known);
  const known = languages.filter((l) => l.known);
  const setKnown = (code: string, name: string, value: boolean) =>
    start(async () => {
      const r = await updateLanguage(code, { known: value });
      if (!r.ok) return void toast.error(r.error);
      router.refresh();
      toast.success(value ? `Marked ${name} as known` : `${name} is back in your study list`, {
        action: { label: "Undo", onClick: () => start(async () => void (await updateLanguage(code, { known: !value }), router.refresh())) },
      });
    });
  const available = LANGUAGE_CATALOG.filter((c) => !languages.some((l) => l.code === c.code));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Language to add" className="w-auto">
          <option value="">Add a languageâ€¦</option>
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
                {visibleTrip.map((l) => (
                  <LanguageCard key={l.code} l={l} today={today} />
                ))}
              </div>
              {tripLangs.length > 9 && (
                <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : `Show all ${tripLangs.length} languages`}
                </Button>
              )}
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
      {(unknown.length > 0 || known.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Layers className="size-4" /> Already speak one of these?
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" disabled={pending}>
                Languages I know{known.length > 0 ? ` (${known.length})` : ""} <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-80 w-60 overflow-y-auto">
              {known.length > 0 && (
                <>
                  <DropdownMenuLabel>Known Â· click to study again</DropdownMenuLabel>
                  {known.map((l) => (
                    <DropdownMenuItem key={l.code} onSelect={() => setKnown(l.code, l.name, false)}>
                      <Check className="size-4 text-accent" /> {l.name}
                    </DropdownMenuItem>
                  ))}
                  {unknown.length > 0 && <DropdownMenuSeparator />}
                </>
              )}
              {unknown.length > 0 && <DropdownMenuLabel>Mark as known</DropdownMenuLabel>}
              {unknown.map((l) => (
                <DropdownMenuItem key={l.code} onSelect={() => setKnown(l.code, l.name, true)}>
                  <span className="size-4" /> {l.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}
