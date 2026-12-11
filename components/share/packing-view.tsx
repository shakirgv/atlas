import { useTranslations } from "next-intl";
import { Check, ShoppingCart } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { FooterLanguageSwitcher } from "@/components/i18n/language-switcher";
import { kgText, type PublicPackingView } from "@/lib/packing-share";
import { cn, gradientFor } from "@/lib/utils";

/** The public, read-only packing list. Server rendered; the boxes show state and can't be ticked. */
export function PublicPackingList({ view }: { view: PublicPackingView }) {
  const t = useTranslations();
  const percent = view.total ? Math.round((view.packed / view.total) * 100) : 0;
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      <header className="rounded-[20px] p-5 text-white shadow-card sm:p-7" style={{ background: gradientFor(view.title) }}>
        <p className="text-sm font-medium text-white/80">{view.subtitle}</p>
        <h1 className="mt-1 text-[32px] font-semibold leading-[1.05] [overflow-wrap:anywhere] sm:text-[42px]">{view.title}</h1>
        {view.dateLine ? <p className="num mt-2 text-sm text-white/85">{view.dateLine}</p> : null}
        {view.subtitle === "Packing list" && view.total > 0 ? (
          <p className="num mt-3 text-sm text-white/90">
            {t("share.packingView.packed", { percent, packed: view.packed, total: view.total })}
          </p>
        ) : null}
      </header>
      {!view.groups.length ? <p className="text-center text-muted">{t("packing.share.public.empty")}</p> : null}
      <div className="columns-1 gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
        {view.groups.map((g, gi) => (
          <section key={gi} className="card p-4" aria-label={g.heading}>
            <h2 className="mb-2 text-lg font-semibold">{g.heading}</h2>
            <ul className="flex flex-col gap-1">
              {g.items.map((i, ii) => (
                <li key={ii} className="flex items-start gap-3 text-sm">
                  <span
                    className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded border", i.state === "packed" ? "border-visited bg-visited text-white" : "border-border")}
                    role="img"
                    aria-label={i.state === "packed" ? t("packing.states.packed") : i.state === "to_buy" ? t("packing.states.toBuy") : t("share.packingView.notPackedYet")}
                  >
                    {i.state === "packed" ? <Check className="size-3" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn(i.state === "packed" && "text-muted line-through")}>{i.name}</span>
                    {i.quantity > 1 ? <span className="num ms-1 text-muted">×{i.quantity}</span> : null}
                    {i.state === "to_buy" ? (
                      <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-planned-soft px-1.5 text-[11px]">
                        <ShoppingCart className="size-3" aria-hidden /> {t("packing.states.toBuy")}
                      </span>
                    ) : null}
                    {i.note ? <span className="block text-xs text-muted">{i.note}</span> : null}
                  </span>
                  {view.weights && i.grams ? <span className="num shrink-0 text-xs text-muted">{i.grams >= 1000 ? kgText(i.grams) : `${i.grams} g`}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <footer className="flex flex-col items-center gap-2 pb-6 text-center text-xs text-muted">
        <span>{t("share.sharedFrom", { app: APP_NAME })}</span>
        <FooterLanguageSwitcher />
      </footer>
    </main>
  );
}
