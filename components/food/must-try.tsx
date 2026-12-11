"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, DatabaseZap, Plus, Sparkles, UtensilsCrossed } from "lucide-react";
import { countryName } from "@/lib/countries";
import { DISH_CATEGORY_META, sortDishes, type DishView } from "@/lib/food";
import { fmtDate } from "@/lib/dates";
import type { PhotoView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StarRating } from "@/components/common/star-rating";
import { DishStatusChip, DishThumb } from "./dish-bits";
import { DishDialog } from "./dish-dialog";
import { SuggestDishesDialog } from "./suggest-dialog";
import { TriedSheet, type TriedPreset, type TriedTarget } from "./tried-sheet";

/** Which dialog is open over a dish list. */
export type DishDialogs = { edit: DishView | "new" | null; tried: TriedTarget | undefined; suggest: string | null };

/** The dialogs a dish list opens: edit or add, Tried it, and the AI suggestions for a country. */
export function DishDialogsHost({ state, setState, dishes, photos, defaults, triedPreset }: { state: DishDialogs; setState: (s: DishDialogs) => void; dishes: readonly DishView[]; photos?: Record<string, PhotoView[]>; defaults?: { countryCode?: string | null }; triedPreset?: TriedPreset }) {
  const close = () => setState({ edit: null, tried: undefined, suggest: null });
  return (
    <>
      {state.edit && <DishDialog key={state.edit === "new" ? "new" : state.edit.id} dish={state.edit === "new" ? null : state.edit} photos={state.edit === "new" ? [] : (photos?.[state.edit.id] ?? [])} existing={dishes} defaults={defaults} onClose={close} />}
      {state.tried !== undefined && <TriedSheet dish={state.tried} preset={triedPreset} onClose={close} />}
      {state.suggest && <SuggestDishesDialog countryCode={state.suggest} onClose={close} />}
    </>
  );
}

export const CLOSED: DishDialogs = { edit: null, tried: undefined, suggest: null };

/** One dish on a list: photo or category icon, name and local name, status, rating, city, and "Tried it". */
export function DishRowItem({ d, onOpen, onTried, showCountry }: { d: DishView; onOpen: () => void; onTried: () => void; showCountry?: boolean }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <DishThumb photo={d.photo} category={d.category} name={d.name} className="size-11" />
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{d.name}</span>
          <span className="truncate text-xs text-muted">
            {[d.local_name, showCountry ? countryName(d.country_code) : null, DISH_CATEGORY_META[d.category].label].filter(Boolean).join(" · ")}
          </span>
          {d.status === "tried" && (d.rating || d.cityLabel || d.tried_on) ? (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              {d.rating ? <StarRating value={d.rating} /> : null}
              <span className="truncate">{[d.cityLabel, d.tried_on ? fmtDate(d.tried_on, "d MMM yyyy") : null].filter(Boolean).join(" · ")}</span>
            </span>
          ) : null}
        </span>
      </button>
      {d.status === "to_try" ? (
        <Button size="sm" variant="secondary" onClick={onTried} className="shrink-0">
          <Check /> Tried it
        </Button>
      ) : (
        <DishStatusChip status="tried" />
      )}
    </li>
  );
}

/** A card of the /food grid. */
export function DishCard({ d, onOpen, onTried }: { d: DishView; onOpen: () => void; onTried: () => void }) {
  return (
    <div className="card card-hover flex flex-col overflow-hidden">
      <button type="button" onClick={onOpen} className="flex flex-1 flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={`Open ${d.name}`}>
        <DishThumb photo={d.photo} category={d.category} name={d.name} className="aspect-[4/3] w-full rounded-none" />
        <span className="flex flex-1 flex-col gap-1 p-3">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{d.name}</span>
              {d.local_name && <span className="block truncate text-xs text-muted">{d.transliteration ? `${d.local_name} · ${d.transliteration}` : d.local_name}</span>}
            </span>
            <DishStatusChip status={d.status} />
          </span>
          {d.rating ? <StarRating value={d.rating} /> : null}
          {d.cityLabel && <span className="truncate text-xs text-muted">{d.cityLabel}</span>}
        </span>
      </button>
      {d.status === "to_try" && (
        <div className="px-3 pb-3">
          <Button size="sm" variant="secondary" onClick={onTried} className="w-full">
            <Check /> Tried it
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * "Must-try dishes" of one country: my list for it, "Tried it" on each, manual add, and "Suggest dishes with AI"
 * when AI is on (the main action while the list is empty).
 */
export function MustTryCard({ countryCode, dishes, photos, aiOn, missing, className, compact }: { countryCode: string; dishes: DishView[]; photos?: Record<string, PhotoView[]>; aiOn: boolean; missing?: boolean; className?: string; compact?: boolean }) {
  const [state, setState] = useState<DishDialogs>(CLOSED);
  const own = sortDishes(dishes.filter((d) => d.country_code === countryCode));
  const tried = own.filter((d) => d.status === "tried").length;
  const shown = compact ? own.slice(0, 6) : own;
  const name = countryName(countryCode);
  return (
    <section className={cn("card p-5", className)} aria-label={`Must-try dishes of ${name}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <UtensilsCrossed className="size-5 text-accent" aria-hidden /> Must-try dishes
        </h2>
        {own.length > 0 && <span className="num text-sm text-muted">{tried === 1 ? "1 tried" : `${tried} tried`} / {own.length}</span>}
      </div>
      {missing ? (
        <p className="flex items-start gap-2 rounded-xl bg-surface-2 p-3 text-sm text-muted">
          <DatabaseZap className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden /> One more SQL step: run supabase/migrations/034_food.sql in the Supabase SQL editor, then reload.
        </p>
      ) : own.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted">{aiOn ? `No dishes for ${name} yet. Let AI suggest the iconic ones, or add your own.` : `No dishes for ${name} yet. Add the ones you want to try.`}</p>
          <div className="flex flex-wrap gap-2">
            {aiOn && (
              <Button onClick={() => setState({ ...CLOSED, suggest: countryCode })}>
                <Sparkles /> Suggest dishes with AI
              </Button>
            )}
            <Button variant="secondary" onClick={() => setState({ ...CLOSED, edit: "new" })}>
              <Plus /> Add a dish
            </Button>
          </div>
        </div>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((d) => (
              <DishRowItem key={d.id} d={d} onOpen={() => setState({ ...CLOSED, edit: d })} onTried={() => setState({ ...CLOSED, tried: d })} />
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setState({ ...CLOSED, edit: "new" })}>
              <Plus /> Add a dish
            </Button>
            {aiOn && (
              <Button size="sm" variant="ghost" onClick={() => setState({ ...CLOSED, suggest: countryCode })}>
                <Sparkles /> Suggest more with AI
              </Button>
            )}
            <Link href={`/food?country=${countryCode}`} className="ml-auto text-sm font-medium text-accent hover:underline">
              {compact && own.length > shown.length ? `See all ${own.length}` : "Open Food log"}
            </Link>
          </div>
        </>
      )}
      <DishDialogsHost state={state} setState={setState} dishes={dishes} photos={photos} defaults={{ countryCode }} triedPreset={{ countryCode }} />
    </section>
  );
}

/**
 * The city page during a trip: the dishes of this country still on my must-try list, with "Tried it" set to this
 * city. Tried ones here are listed after.
 */
export function ToTryHere({ countryCode, cityId, cityName, dishes, photos, aiOn, day }: { countryCode: string; cityId: string; cityName: string; dishes: DishView[]; photos?: Record<string, PhotoView[]>; aiOn: boolean; /** The day "Tried it" starts on: today during the stay, else a day of it. */ day?: string | null }) {
  const [state, setState] = useState<DishDialogs>(CLOSED);
  const own = dishes.filter((d) => d.country_code === countryCode);
  const toTry = sortDishes(own.filter((d) => d.status === "to_try"));
  const triedHere = own.filter((d) => d.status === "tried" && d.city_id === cityId);
  const name = countryName(countryCode);
  return (
    <section className="card p-5" aria-label={`To try in ${cityName}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <UtensilsCrossed className="size-5 text-accent" aria-hidden /> To try here
        </h2>
        {triedHere.length > 0 && <span className="text-sm text-muted">{triedHere.length === 1 ? `1 tried in ${cityName}` : `${triedHere.length} tried in ${cityName}`}</span>}
      </div>
      {toTry.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted">{own.length ? `Everything on your ${name} list is tried.` : `Nothing on your ${name} must-try list yet.`}</p>
          <div className="flex flex-wrap gap-2">
            {aiOn && own.length === 0 && (
              <Button size="sm" onClick={() => setState({ ...CLOSED, suggest: countryCode })}>
                <Sparkles /> Suggest dishes with AI
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => setState({ ...CLOSED, tried: null })}>
              <Check /> Tried a dish
            </Button>
          </div>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {toTry.slice(0, 8).map((d) => (
            <DishRowItem key={d.id} d={d} onOpen={() => setState({ ...CLOSED, edit: d })} onTried={() => setState({ ...CLOSED, tried: d })} />
          ))}
        </ul>
      )}
      {toTry.length > 0 && (
        <div className="mt-3 flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setState({ ...CLOSED, tried: null })}>
            <Plus /> Tried something else
          </Button>
          <Link href={`/food?country=${countryCode}&status=to_try`} className="ml-auto text-sm font-medium text-accent hover:underline">
            {toTry.length > 8 ? `See all ${toTry.length}` : "Open Food log"}
          </Link>
        </div>
      )}
      <DishDialogsHost state={state} setState={setState} dishes={dishes} photos={photos} defaults={{ countryCode }} triedPreset={{ countryCode, cityId, date: day ?? null }} />
    </section>
  );
}
