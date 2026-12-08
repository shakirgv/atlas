"use client";
import { cn } from "@/lib/utils";
import { useEmbedded } from "./embedded";

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  // Inside a trip's tab the tab already names the section.
  const embedded = useEmbedded();
  return (
    <div className={cn("flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="flex min-w-0 flex-col gap-1.5">
        {eyebrow && !embedded ? <div className="eyebrow">{eyebrow}</div> : null}
        {embedded ? <h2 className="sr-only">{title}</h2> : <h1 className="text-[32px] font-semibold sm:text-[40px]">{title}</h1>}
        {description ? <p className="max-w-2xl text-[15px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function SectionTitle({ children, action, className }: { children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)}>
      <h2 className="text-xl font-semibold">{children}</h2>
      {action}
    </div>
  );
}
