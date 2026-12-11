import { tr } from "@/lib/i18n";
/**
 * Return packing: the same list without what stays behind, plus a "Don't forget" group of things people
 * leave in hotel rooms. Its ticks (return_packed) are separate from "packed" for the way out.
 * Pure: server, browser and tests.
 */
import { extrasOf, isBeforeYouGo, isConsumable } from "@/lib/packing";
import type { PackingItem } from "@/lib/types";

export type DontForget = { id: string; label: string; hint: string };

/** Items that come home: not "Before you go", not marked "leave behind", not used up. */
export function returnItems(items: PackingItem[]) {
  const keep: PackingItem[] = [];
  const left: PackingItem[] = [];
  for (const i of items) {
    if (isBeforeYouGo(i.category)) continue;
    if (extrasOf(i).leaveBehind || isConsumable(i.label)) left.push(i);
    else keep.push(i);
  }
  return { keep, left };
}

const has = (items: PackingItem[], re: RegExp) => items.some((i) => re.test(i.label));

/** The "Don't forget" group, from what the trip has. */
export function dontForget(input: { items: PackingItem[]; stays: number; entryLabels: string[]; shopping: boolean }): DontForget[] {
  const { items, stays, entryLabels, shopping } = input;
  const out: DontForget[] = [
    { id: "chargers", label: tr("packing.returnTrip.items.chargers"), hint: tr("packing.returnTrip.items.chargersHint") },
  ];
  if (has(items, /adapt/i)) out.push({ id: "adapters", label: tr("packing.returnTrip.items.adapters"), hint: tr("packing.returnTrip.items.adaptersHint") });
  if (stays > 0) out.push({ id: "safe", label: tr("packing.returnTrip.items.safe"), hint: tr("packing.returnTrip.items.safeHint") });
  out.push({ id: "passport", label: tr("packing.items.passport"), hint: tr("packing.returnTrip.items.passportHint") });
  if ([...entryLabels, ...items.map((i) => i.label)].some((l) => /migration card/i.test(l))) out.push({ id: "migration-card", label: tr("packing.returnTrip.items.migrationCard"), hint: tr("packing.returnTrip.items.migrationCardHint") });
  out.push({ id: "laundry", label: tr("packing.returnTrip.items.laundry"), hint: tr("packing.returnTrip.items.laundryHint") });
  if (shopping) out.push({ id: "souvenirs", label: tr("packing.returnTrip.items.souvenirs"), hint: tr("packing.returnTrip.items.souvenirsHint") });
  return out;
}
