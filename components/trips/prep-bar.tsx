"use client";
import { useTranslations } from "next-intl";
import { Hint } from "@/components/ui/hint";
import type { PrepSummary } from "@/lib/trip-view";
import { cn } from "@/lib/utils";

/** "Prep 83%" with a bar. Hover or tap lists the steps still open. */
export function PrepBar({ prep, onPhoto, className }: { prep: PrepSummary; onPhoto?: boolean; className?: string }) {
  const t = useTranslations();
  return (
    <Hint
      label={t("trips.prep.showSteps", { percent: prep.percent })}
      className={cn("flex items-center gap-2", className)}
      content={
        prep.open.length ? (
          <>
            <p className="mb-1.5 font-semibold">{t("trips.prep.stillToDo")}</p>
            <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto text-start">
              {prep.open.map((s) => (
                <li key={s.label}>
                  <span className="font-medium">{s.label}</span>
                  {s.detail ? <span className="text-muted"> · {s.detail}</span> : null}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{t("trips.prep.allDone")}</p>
        )
      }
    >
      <span className={cn("num shrink-0 text-xs font-medium", onPhoto ? "text-white/90" : "text-muted")}>{t("trips.prep.percent", { percent: prep.percent })}</span>
      <span className={cn("block h-1.5 min-w-14 flex-1 overflow-hidden rounded-full", onPhoto ? "bg-white/25" : "bg-ink/10 dark:bg-white/10")}>
        <span className={cn("block h-full rounded-full", onPhoto ? "bg-white" : "bg-accent")} style={{ width: `${prep.percent}%` }} />
      </span>
    </Hint>
  );
}
