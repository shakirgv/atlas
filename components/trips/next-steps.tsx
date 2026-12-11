"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowRight, Check, Clock3 } from "lucide-react";
import type { Step, TripProgress } from "@/lib/trip-progress";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/components/shell/workspace";

export function NextSteps({ progress, tripId, onEditTrip }: { progress: TripProgress; tripId: string; onEditTrip: () => void }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const next = progress.open[0]?.key;
  const act = (s: Step) => (s.action === "add-countries" ? () => ws.openQuickAdd({ kind: "country", tripId }) : s.action === "edit-trip" ? onEditTrip : null);
  return (
    <section className="card p-5" aria-labelledby="next-steps">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="next-steps" className="text-xl font-semibold">
          {t("trips.nextSteps.title")}
        </h2>
        <span className="num text-sm text-muted">{t("trips.prep.percent", { percent: progress.percent })}</span>
      </div>
      <div className="mb-4 flex gap-1" aria-hidden>
        {progress.steps.map((s) => (
          <span key={s.key} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10">
            <span className="block h-full bg-visited" style={{ width: `${Math.round(s.share * 100)}%` }} />
          </span>
        ))}
      </div>
      <ol className="flex flex-col gap-1">
        {progress.steps.map((s, i) => {
          const done = s.state === "done";
          const onClick = done ? null : act(s);
          const isNext = s.key === next;
          const inner = (
            <>
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
                  done ? "bg-visited text-white" : isNext ? "bg-accent text-white" : s.state === "partial" ? "bg-planned-soft text-ink ring-1 ring-planned" : "bg-surface-2 text-muted ring-1 ring-border",
                )}
              >
                {done ? <Check className="size-4" strokeWidth={3} /> : s.state === "not_due" ? <Clock3 className="size-3.5" /> : i + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn("text-sm font-medium", done && "text-muted")}>{s.label}</span>
                  {s.count && s.state === "partial" && <span className="num shrink-0 text-xs text-muted">{t("common.countOfTotal", { done: s.count.done, total: s.count.total })}</span>}
                </span>
                <span className="line-clamp-2 text-xs text-muted">{s.hint}</span>
                <span className="sr-only">{done ? t("common.done") : s.state === "partial" ? t("trips.nextSteps.partlyDone") : s.state === "not_due" ? t("trips.nextSteps.notYetDue") : t("trips.nextSteps.toDo")}</span>
              </span>
              {!done && <ArrowRight className={cn("size-4 shrink-0", isNext ? "text-accent" : "text-muted")} />}
            </>
          );
          const cls = cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start transition-colors", !done && "hover:bg-ink/[0.04] dark:hover:bg-white/[0.04]", isNext && "bg-accent-soft hover:bg-accent-soft");
          return (
            <li key={s.key}>
              {done ? (
                <div className={cls}>{inner}</div>
              ) : onClick ? (
                <button type="button" onClick={onClick} className={cls}>
                  {inner}
                </button>
              ) : (
                <Link href={s.href} className={cls}>
                  {inner}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
