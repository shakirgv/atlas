"use client";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowRight, CheckCircle2, Flag, Link2, MapPin, Sun } from "lucide-react";
import { tidyBudget } from "@/actions/budget";
import type { TidyChange, TidyItem } from "@/lib/budget-tidy";
import { fmtDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn, pluralize } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { SubmitButton } from "@/components/forms/form-bits";

const GROUPS: { type: TidyChange["type"]; title: string; hint: string; icon: typeof MapPin }[] = [
  { type: "scope", title: "Where it counts", hint: "Cross-border trips leave their country's cap; costs with no country count for the whole trip.", icon: MapPin },
  { type: "link", title: "Linked to a booking", hint: "The estimate and its booking keep the same cost from now on.", icon: Link2 },
  { type: "perDay", title: "Per-day estimates", hint: "Same total, now worked out as a daily rate × the days of the stay.", icon: Sun },
  { type: "flag", title: "Notes to check", hint: "The note says a daily rate, but the amount doesn't match it. Nothing changes but a flag.", icon: Flag },
];

/**
 * The tidy-up, reviewed before it is saved: each change with what the expense is now and what it becomes.
 * Untick any to leave it. After saving, the same list shows what was changed.
 */
export function TidyDialog({ tripId, items, currency, onOpenChange }: { tripId: string; items: TidyItem[]; currency: string; onOpenChange: (open: boolean) => void }) {
  const [picked, setPicked] = useState(() => new Set(items.map((i) => i.key)));
  const [saved, setSaved] = useState<TidyItem[] | null>(null);
  const [pending, start] = useTransition();
  const shown = saved ?? items;
  const groups = useMemo(() => GROUPS.map((g) => ({ ...g, rows: shown.filter((i) => i.change.type === g.type) })).filter((g) => g.rows.length), [shown]);

  const toggle = (key: string, on: boolean) =>
    setPicked((p) => {
      const next = new Set(p);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const apply = () =>
    start(async () => {
      const chosen = items.filter((i) => picked.has(i.key));
      const res = await tidyBudget(tripId, chosen.map((i) => i.change));
      if (!res.ok) return void toast.error(res.error);
      setSaved(chosen);
      toast.success("Budget tidied up", { description: `${pluralize(chosen.length, "change")} saved.` });
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={saved ? "What changed" : "Tidy up this budget"}
      description={saved ? `${pluralize(saved.length, "change")} saved. Totals are the same as before.` : "Review each change. Untick any you'd rather leave as it is. Totals stay the same."}
      footer={
        saved ? (
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <SubmitButton pending={pending} disabled={!picked.size} onClick={apply}>
              {picked.size ? `Apply ${pluralize(picked.size, "change")}` : "Nothing picked"}
            </SubmitButton>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5 pb-2">
        {!saved && items.length > 1 && (
          <div className="flex items-center gap-3 text-xs">
            <button type="button" className="font-medium text-accent" onClick={() => setPicked(new Set(items.map((i) => i.key)))}>
              Select all
            </button>
            <button type="button" className="font-medium text-muted hover:text-ink" onClick={() => setPicked(new Set())}>
              Select none
            </button>
          </div>
        )}
        {groups.map((g) => (
          <section key={g.type} className="flex flex-col gap-2" aria-label={g.title}>
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <g.icon className="size-4 text-muted" /> {g.title} <span className="font-normal text-muted">({g.rows.length})</span>
              </h3>
              <p className="text-xs text-muted">{g.hint}</p>
            </div>
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {g.rows.map((i) => {
                const on = picked.has(i.key);
                return (
                  <li key={i.key}>
                    <label className={cn("flex items-start gap-3 px-3 py-2.5", !saved && "cursor-pointer hover:bg-surface-2", !saved && !on && "opacity-55")}>
                      {saved ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <Checkbox checked={on} onCheckedChange={(v) => toggle(i.key, v === true)} className="mt-0.5" aria-label={`Apply: ${i.title}`} />}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="truncate text-sm font-medium">{i.title}</span>
                          <span className="num shrink-0 text-xs text-muted">
                            {fmtDate(i.date)} · {formatMoney(i.amountBase, currency)}
                          </span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-muted line-through decoration-ink/30">{i.from}</span>
                          <ArrowRight className="size-3 text-muted" />
                          <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-medium text-ink">{i.to}</span>
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </ResponsiveDialog>
  );
}
