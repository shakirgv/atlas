"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Moon, PenLine } from "lucide-react";
import { toast } from "sonner";
import { skipMemoryPrompt } from "@/actions/memories";
import { pickPromptDay, promptBody, promptOverride, promptTitle, type PromptDay } from "@/lib/memory-prompt";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/shell/workspace";

/**
 * "How was Day 3 · Moscow?" with Write and Skip today. Shown from 19:00 in the trip city's time zone on a
 * trip day that has no memory yet. Write opens the composer filled in; nothing is saved until I click Save.
 * For testing, `?now=2027-01-20T19:30` fixes the time.
 */
export function DailyPrompt({ days, className, at = "19:00" }: { days: PromptDay[]; className?: string; /** Settings → Planning defaults; null turns the prompt off. */ at?: string | null }) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const [day, setDay] = useState<PromptDay | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [pending, start] = useTransition();

  // Decided in the browser, after mount, so the hour is the real local one (and the server HTML matches).
  useEffect(() => {
    const pick = () => setDay(at === null ? null : pickPromptDay(days.filter((d) => !skipped.includes(`${d.tripId}:${d.date}`)), new Date(), promptOverride(), Number(at.slice(0, 2))));
    pick();
    const t = window.setInterval(pick, 5 * 60_000);
    return () => window.clearInterval(t);
  }, [days, skipped, at]);

  if (!day) return null;
  const write = () =>
    ws.openQuickAdd({
      kind: "memory",
      cityId: day.cityId ?? undefined,
      tripCountryId: day.countryId ?? undefined,
      draft: { tripId: day.tripId, date: day.date, dayId: day.dayId ?? undefined, title: day.dayTitle ?? "", body: promptBody(day) },
    });
  const skip = () =>
    start(async () => {
      setSkipped((s) => [...s, `${day.tripId}:${day.date}`]);
      const res = await skipMemoryPrompt(day.tripId, day.date);
      if (!res.ok) toast.error(res.error);
    });

  return (
    <section className={className} aria-label={tx("memories.prompt.label")} data-testid="daily-prompt">
      <div className="card flex flex-wrap items-center gap-3 p-4 sm:p-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
          <Moon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold leading-tight">{promptTitle(day)}</h2>
          <p className="text-sm text-muted">{day.dayTitle ? tr("memories.prompt.hintTitled", { title: day.dayTitle }) : tr("memories.prompt.hint")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={skip} disabled={pending}>
            {tx("memories.prompt.skip")}
          </Button>
          <Button onClick={write}>
            <PenLine /> {tx("memories.prompt.write")}
          </Button>
        </div>
      </div>
    </section>
  );
}
