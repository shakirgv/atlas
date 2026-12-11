"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles } from "lucide-react";
import { saveSuggestedDishes, suggestDishes, type DishSuggestion } from "@/actions/food";
import { countryName } from "@/lib/countries";
import { DISH_CATEGORY_META, DISH_FLAG_LABELS } from "@/lib/food";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { AiChip } from "./dish-bits";

/**
 * "Suggest dishes with AI": asks for a country's iconic dishes, then lists them to tick. Nothing is saved until
 * "Add N dishes"; closing the dialog throws the suggestions away. Dishes already on the list can't be ticked.
 */
export function SuggestDishesDialog({ countryCode, onClose }: { countryCode: string; onClose: () => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [list, setList] = useState<DishSuggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<boolean[]>([]);
  const country = countryName(countryCode);

  const ask = useCallback(
    () =>
      suggestDishes(countryCode).then((r) => {
        if (!r.ok) return setError(r.error);
        setList(r.data);
        setPicked(r.data.map((d) => !d.duplicateOf));
      }),
    [countryCode],
  );
  // Ask once when the dialog opens.
  useEffect(() => {
    void ask();
  }, [ask]);
  const load = () => {
    setError(null);
    setList(null);
    void ask();
  };

  const count = picked.filter(Boolean).length;
  const fresh = list?.filter((d) => !d.duplicateOf).length ?? 0;
  const save = () =>
    start(async () => {
      if (!list) return;
      const chosen = list.filter((d, i) => picked[i] && !d.duplicateOf).map(({ duplicateOf: _d, ...d }) => d);
      const res = await saveSuggestedDishes(countryCode, chosen);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${res.data.added === 1 ? "1 dish" : `${res.data.added} dishes`} added to your ${country} must-try list${res.data.skipped ? ` (${res.data.skipped} already there)` : ""}`);
      router.refresh();
      onClose();
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && !pending && onClose()}
      title={t("food.suggest.title", { country })}
      description={t("food.suggest.description")}
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t("common.discard")}
          </Button>
          <Button onClick={save} disabled={pending || !list || count === 0}>
            {pending ? t("food.suggest.adding") : count === 1 ? t("food.suggestDialog.add1Dish") : t("food.suggestDialog.addDishes", { count })}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AiChip label={t("food.suggest.chip")} />
          {list && fresh > 0 && (
            <span className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setPicked(list.map((d) => !d.duplicateOf))}>
                {t("food.suggest.selectAll")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPicked(list.map(() => false))}>
                {t("food.suggest.selectNone")}
              </Button>
            </span>
          )}
        </div>
        {error ? (
          <div className="flex flex-col items-start gap-2 rounded-xl bg-danger-soft p-4 text-sm" role="alert">
            <span>{error}</span>
            <Button size="sm" variant="secondary" onClick={load}>
              {t("common.tryAgain")}
            </Button>
          </div>
        ) : !list ? (
          <p className="flex items-center gap-2 py-10 text-sm text-muted" role="status">
            <Loader2 className="size-4 animate-spin" /> {t("food.suggest.loading", { country })}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
            {list.map((d, i) => {
              const Icon = DISH_CATEGORY_META[d.category].icon;
              const id = `suggest-${i}`;
              return (
                <li key={`${d.name}-${i}`} className="flex items-start gap-3 p-3">
                  <Checkbox id={id} checked={picked[i] ?? false} disabled={Boolean(d.duplicateOf)} onCheckedChange={(v) => setPicked((p) => p.map((x, j) => (j === i ? v === true : x)))} className="mt-1" />
                  <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium">{d.name}</span>
                      {d.local_name && (
                        <span className="text-sm text-muted">
                          {d.local_name}
                          {d.transliteration ? ` · ${d.transliteration}` : ""}
                        </span>
                      )}
                    </span>
                    {d.description && <span className="text-sm text-muted">{d.description}</span>}
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <Icon className="size-3.5" aria-hidden /> {DISH_CATEGORY_META[d.category].label}
                      {d.flags.length > 0 && <span>· {d.flags.map((f) => DISH_FLAG_LABELS[f]).join(", ")}</span>}
                      {d.duplicateOf && <span className="font-medium text-ink">· {t("food.suggest.already", { name: d.duplicateOf })}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {list && (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Sparkles className="size-3.5" aria-hidden /> {t("food.suggest.footnote")}
          </p>
        )}
      </div>
    </ResponsiveDialog>
  );
}
