"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { fmtRange } from "@/lib/dates";
import { extrasOf, isBeforeYouGo, itemState, orderCategories } from "@/lib/packing";
import type { PackingPageData } from "@/lib/server/packing-data";
import type { PackingItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Segmented, Switch } from "@/components/ui/misc";

export type PrintOptions = { list: "all" | "shopping"; group: "category" | "bag"; notes: boolean; quantities: boolean; hidePacked: boolean };

const LABELS: Record<"notes" | "quantities" | "hidePacked", string> = {
  get notes() { return tr("packing.print.notes"); },
  get quantities() { return tr("packing.print.quantities"); },
  get hidePacked() { return tr("packing.print.hidePacked"); },
};

/** Groups to print, after the options. Pure enough to reason about; used by the page below. */
export function printGroups(data: Pick<PackingPageData, "trip" | "bags">, items: PackingItem[], o: PrintOptions) {
  let list = items;
  if (o.list === "shopping") list = list.filter((i) => itemState(i) === "to_buy");
  if (o.hidePacked) list = list.filter((i) => itemState(i) !== "packed");
  if (o.group === "bag" && data.bags && o.list === "all") {
    const things = list.filter((i) => !isBeforeYouGo(i.category));
    return [
      { heading: tr("packing.templates.beforeYouGo"), items: list.filter((i) => isBeforeYouGo(i.category)) },
      ...data.bags.map((b) => ({ heading: b.name, items: things.filter((i) => i.bag_id === b.id) })),
      { heading: tr("packing.list.notInBag"), items: things.filter((i) => !data.bags!.some((b) => b.id === i.bag_id)) },
    ].filter((g) => g.items.length);
  }
  return orderCategories(data.trip.prefs, list.map((i) => i.category))
    .map((c) => ({ heading: c, items: list.filter((i) => i.category === c) }))
    .filter((g) => g.items.length);
}

/** A clean A4 checklist: empty boxes, two columns, a category never split across a page where it fits. */
export function PrintPacking({ data, initial }: { data: PackingPageData; initial: PrintOptions }) {
  const t = useTranslations();
  const [o, setO] = useState(initial);
  const groups = printGroups(data, data.items, o);
  const dates = data.trip.start || data.trip.end ? fmtRange(data.trip.start, data.trip.end) : null;
  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" asChild>
          <Link href={`/packing?trip=${data.trip.id}`}>
            <ArrowLeft /> {t("packing.print.back")}
          </Link>
        </Button>
        <Button onClick={() => window.print()} disabled={!groups.length}>
          <Printer /> {t("packing.print.printButton")}
        </Button>
      </div>

      <section aria-label={t("packing.print.what")} className="no-print card mb-6 flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="eyebrow">{t("packing.toolbar.print")}</span>
            <Segmented value={o.list} onChange={(list) => setO({ ...o, list })} options={[{ value: "all", label: t("packing.print.whole") }, { value: "shopping", label: t("packing.views.shopping") }]} />
          </div>
          {data.bags && o.list === "all" && (
            <div className="flex flex-col gap-1.5">
              <span className="eyebrow">{t("packing.toolbar.groupBy")}</span>
              <Segmented value={o.group} onChange={(group) => setO({ ...o, group })} options={[{ value: "category", label: t("packing.category") }, { value: "bag", label: t("packing.details.bag") }]} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <Switch checked={o[k]} onCheckedChange={(v) => setO({ ...o, [k]: v })} aria-label={LABELS[k]} />
              {LABELS[k]}
            </label>
          ))}
        </div>
      </section>

      <article className="bg-white text-[#15181E] print:p-0 sm:rounded-xl sm:p-8 sm:shadow-card">
        <header className="mb-5 flex items-end justify-between gap-4 border-b-2 border-[#15181E] pb-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#5b6170] uppercase">{o.list === "shopping" ? t("packing.views.shopping") : t("settings.shareLinks.types.packing")}</p>
            <h1 className="text-2xl font-semibold">{data.trip.title}</h1>
          </div>
          <p className="num text-sm text-[#5b6170]">{dates}</p>
        </header>
        {!groups.length ? (
          <p className="text-sm text-[#5b6170]">{o.list === "shopping" ? t("packing.printPacking.nothingBuy") : t("packing.printPacking.nothingPrintTheseOptions")}</p>
        ) : (
          <div className="columns-2 gap-8 [column-fill:balance]">
            {groups.map((g) => (
              <section key={g.heading} className="print-break mb-5 break-inside-avoid">
                <h2 className="mb-1.5 border-b border-[#d9dbe0] pb-1 text-sm font-semibold tracking-wide uppercase">{g.heading}</h2>
                <ul className="flex flex-col gap-1">
                  {g.items.map((i) => {
                    const x = extrasOf(i);
                    return (
                      <li key={i.id} className="flex items-start gap-2 text-[13px] leading-snug">
                        <span className="mt-0.5 size-3.5 shrink-0 rounded-[3px] border-[1.5px] border-[#15181E]" aria-hidden />
                        <span>
                          {x.name}
                          {o.quantities && x.quantity > 1 ? <span className="num"> ×{x.quantity}</span> : null}
                          {o.notes && x.note ? <span className="block text-[11px] text-[#5b6170]">{x.note}</span> : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
        <footer className="mt-6 text-right text-[10px] text-[#8a8f9c]">{APP_NAME}</footer>
      </article>
    </div>
  );
}
