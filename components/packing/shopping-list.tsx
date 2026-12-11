"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Printer, ShoppingCart } from "lucide-react";
import { extrasOf, itemState, orderCategories } from "@/lib/packing";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/misc";
import { categoryIcon } from "./category-icon";
import { ShareListButton } from "./share-list";
import { usePacking } from "./store";

/** Everything marked "To buy", by category. Ticking one means bought: it moves to Ready. */
export function ShoppingList() {
  const t = useTranslations();
  const { data, items, setState } = usePacking();
  const list = items.filter((i) => itemState(i) === "to_buy");
  const groups = orderCategories(data.trip.prefs, list.map((i) => i.category))
    .map((c) => ({ c, list: list.filter((i) => i.category === c) }))
    .filter((g) => g.list.length);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-muted">Tick what you&rsquo;ve bought: it moves to Ready on the packing list.</p>
        <Button variant="secondary" size="sm" asChild>
          <Link href={`/packing/print?trip=${data.trip.id}&list=shopping`}>
            <Printer /> {t("packing.shopping.print")}
          </Link>
        </Button>
        <ShareListButton shopping />
      </div>
      {!groups.length ? (
        <div className="card flex flex-col items-center gap-2 p-8 text-center">
          <ShoppingCart className="size-6 text-muted" aria-hidden />
          <p className="text-sm text-muted">Nothing to buy. Use “Mark ‘To buy’” in an item’s menu (or long-press it on a phone).</p>
        </div>
      ) : (
        <div className="columns-1 gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
          {groups.map(({ c, list }) => {
            const Icon = categoryIcon(c, data.trip.prefs);
            return (
              <section key={c} className="card p-4" aria-label={c}>
                <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold">
                  <Icon className="size-4 text-muted" aria-hidden /> {c}
                  <span className="num ml-auto text-xs font-medium text-muted">{list.length}</span>
                </h2>
                <ul className="flex flex-col">
                  {list.map((i) => {
                    const x = extrasOf(i);
                    return (
                      <li key={i.id} className="flex min-h-11 items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-ink/[0.03]">
                        <Checkbox id={`buy-${i.id}`} checked={false} onCheckedChange={() => setState([i.id], "ready")} />
                        <label htmlFor={`buy-${i.id}`} className="flex-1 cursor-pointer text-sm">
                          {x.name}
                          {x.quantity > 1 && <span className="num ml-1 text-muted">×{x.quantity}</span>}
                          {x.note && <span className="block text-xs text-muted">{x.note}</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
