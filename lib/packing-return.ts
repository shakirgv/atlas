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
    { id: "chargers", label: "Chargers and cables", hint: "Check the sockets by the bed and desk" },
  ];
  if (has(items, /adapt/i)) out.push({ id: "adapters", label: "Plug adapters", hint: "Still in the wall?" });
  if (stays > 0) out.push({ id: "safe", label: "Everything in the hotel safe", hint: "Passport, cash, cards, jewellery" });
  out.push({ id: "passport", label: "Passport", hint: "And any boarding passes" });
  if ([...entryLabels, ...items.map((i) => i.label)].some((l) => /migration card/i.test(l))) out.push({ id: "migration-card", label: "Migration card", hint: "Shown at border control on the way out" });
  out.push({ id: "laundry", label: "Laundry", hint: "Drying in the bathroom, or at the hotel laundry" });
  if (shopping) out.push({ id: "souvenirs", label: "Souvenirs", hint: "From your shopping budget" });
  return out;
}
