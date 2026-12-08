import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** A dashboard card with a titled header. */
export function Panel({ title, icon: Icon, action, children, className }: { title: string; icon: LucideIcon; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("card flex min-w-0 flex-col p-5", className)} aria-label={title}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Icon className="size-5 shrink-0 text-accent" /> {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
