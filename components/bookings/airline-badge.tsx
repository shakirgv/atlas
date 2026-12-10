import { Plane } from "lucide-react";
import { airlineInitials } from "@/lib/airline-data";
import { cn } from "@/lib/utils";

/** An airline as its code or initials in a plain badge: no logos or trademarks. */
export function AirlineBadge({ code, name, className }: { code: string | null | undefined; name: string | null | undefined; className?: string }) {
  const text = airlineInitials(code, name);
  return (
    <span title={name ?? code ?? undefined} aria-hidden className={cn("num grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-[11px] font-bold tracking-wide text-accent", className)}>
      {text || <Plane className="size-3.5" />}
    </span>
  );
}
