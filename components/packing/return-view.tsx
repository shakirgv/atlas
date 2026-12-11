"use client";
import { useTranslations } from "next-intl";
import { AlertCircle, Undo2 } from "lucide-react";
import { extrasOf, orderCategories } from "@/lib/packing";
import { dontForget, returnItems } from "@/lib/packing-return";
import { cn } from "@/lib/utils";
import { Checkbox, Progress } from "@/components/ui/misc";
import { usePackingUi } from "@/hooks/use-packing-ui";
import { categoryIcon } from "./category-icon";
import { usePacking } from "./store";

const STAYS = new Set(["hotel", "hostel", "apartment"]);

/** Packing to go home: its own ticks and progress, apart from "% packed" for the way out. */
export function ReturnView() {
  const t = useTranslations();
  const { data, items, setReturn } = usePacking();
  const [ui, setUi] = usePackingUi(data.trip.id);
  const { keep, left } = returnItems(items);
  const checks = dontForget({ items, stays: data.bookings.filter((b) => STAYS.has(b.type)).length, entryLabels: data.entry.map((e) => e.label), shopping: data.shopping });
  const doneChecks = checks.filter((c) => ui.returnChecks.includes(c.id)).length;
  const doneItems = keep.filter((i) => extrasOf(i).returnPacked).length;
  const total = keep.length + checks.length;
  const done = doneItems + doneChecks;
  const groups = orderCategories(data.trip.prefs, keep.map((i) => i.category))
    .map((c) => ({ c, list: keep.filter((i) => i.category === c) }))
    .filter((g) => g.list.length);
  const toggleCheck = (id: string) => setUi((u) => ({ returnChecks: u.returnChecks.includes(id) ? u.returnChecks.filter((x) => x !== id) : [...u.returnChecks, id] }));

  return (
    <div className="flex flex-col gap-4">
      <div className="card p-5">
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-display text-xl font-semibold">
            <Undo2 className="me-1.5 inline size-4" aria-hidden />
            {t.rich("packing.returnTrip.percentPackedHome", { percent: total ? Math.round((done / total) * 100) : 0, strong: (c) => <span className="num">{c}</span> })}
          </span>
          <span className="num text-sm text-muted">
            {done}/{total}
          </span>
        </div>
        <Progress value={total ? (done / total) * 100 : 0} color="var(--wishlist)" />
        {left.length > 0 && <p className="mt-2 text-xs text-muted">{t("packing.returnTrip.leftOutLine", { count: left.length, names: `${left.map((i) => extrasOf(i).name).slice(0, 4).join(", ")}${left.length > 4 ? "…" : ""}` })}</p>}
        {!data.ready && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-danger">
            <AlertCircle className="size-3.5" aria-hidden /> {t("packing.returnTrip.migrationNote")}
          </p>
        )}
      </div>

      <section className="card border-planned/50 bg-planned-soft/40 p-4" aria-label={t("packing.returnView.dontForget")}>
        <h2 className="mb-2 text-lg font-semibold">{t("packing.returnTrip.dontForget")}</h2>
        <ul className="flex flex-col">
          {checks.map((c) => {
            const on = ui.returnChecks.includes(c.id);
            return (
              <li key={c.id} className="flex min-h-11 items-start gap-3 rounded-lg px-1 py-1.5">
                <Checkbox id={`rf-${c.id}`} checked={on} onCheckedChange={() => toggleCheck(c.id)} className="mt-0.5" />
                <label htmlFor={`rf-${c.id}`} className={cn("flex-1 cursor-pointer text-sm", on && "text-muted line-through")}>
                  {c.label}
                  <span className="block text-xs text-muted no-underline">{c.hint}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="columns-1 gap-4 md:columns-2 xl:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid">
        {groups.map(({ c, list }) => {
          const Icon = categoryIcon(c, data.trip.prefs);
          const n = list.filter((i) => extrasOf(i).returnPacked).length;
          return (
            <section key={c} className="card p-4" aria-label={c}>
              <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold">
                <Icon className="size-4 text-muted" aria-hidden /> {c}
                <span className="num ms-auto text-xs font-medium text-muted">
                  {n}/{list.length}
                </span>
              </h2>
              <ul className="flex flex-col">
                {list.map((i) => {
                  const x = extrasOf(i);
                  return (
                    <li key={i.id} className="flex min-h-10 items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-ink/[0.03]">
                      <Checkbox id={`rt-${i.id}`} checked={x.returnPacked} disabled={!data.ready} onCheckedChange={(v) => setReturn([i.id], Boolean(v))} />
                      <label htmlFor={`rt-${i.id}`} className={cn("flex-1 cursor-pointer text-sm", x.returnPacked && "text-muted line-through")}>
                        {x.name}
                        {x.quantity > 1 && <span className="num ms-1 text-muted">×{x.quantity}</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
