"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, Info } from "lucide-react";
import type { DocWarning } from "@/lib/document-warnings";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const SEEN_KEY = "atlas:document-warnings-seen";
/** Banners shown at once; the rest wait behind "Show N more". */
export const BANNERS_SHOWN = 2;

function Banner({ w, onReview }: { w: DocWarning; onReview: () => void }) {
  const t = useTranslations();
  return (
    <div role="alert" className={cn("flex items-start gap-3 rounded-2xl border p-4", w.level === "danger" ? "border-danger/30 bg-danger-soft" : "border-planned/40 bg-planned-soft")}>
      <AlertTriangle className={cn("mt-0.5 size-5 shrink-0", w.level === "danger" ? "text-danger" : "text-[#b57a14] dark:text-planned")} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{w.title}</p>
        {w.subtitle && <p className="text-xs font-medium text-muted">{w.subtitle}</p>}
        <p className="text-sm text-muted">{w.detail}</p>
      </div>
      <Button size="sm" variant="secondary" onClick={onReview}>
        {t("common.review")}
      </Button>
    </div>
  );
}

/**
 * Document warnings above the tabs. Real trips: at most two banners, then "Show N more". After the first
 * visit they start folded into one line. Dream trips: grey notes, folded under "Dream trips (N notes)".
 */
export function WarningBanners({ warnings }: { warnings: DocWarning[] }) {
  const tx = useTranslations();
  const router = useRouter();
  const real = warnings.filter((w) => !w.dream);
  const dream = warnings.filter((w) => w.dream);
  // Folded until this browser is known to have been here before; the first visit opens them.
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [dreamOpen, setDreamOpen] = useState(false);
  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(SEEN_KEY) === "1";
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Storage refused: stay folded.
    }
    if (seen) return;
    const t = setTimeout(() => setOpen(true), 0);
    return () => clearTimeout(t);
  }, []);

  if (!real.length && !dream.length) return null;
  const review = (w: DocWarning) => router.push(w.href, { scroll: false });
  const shown = all ? real : real.slice(0, BANNERS_SHOWN);

  return (
    <div className="flex flex-col gap-2">
      {real.length > 0 &&
        (open ? (
          <>
            {shown.map((w) => (
              <Banner key={w.key} w={w} onReview={() => review(w)} />
            ))}
            <div className="flex flex-wrap gap-3 text-xs font-medium text-accent">
              {real.length > BANNERS_SHOWN && (
                <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all}>
                  {all ? tx("common.showFewer") : tx("common.showMoreCount", { count: real.length - BANNERS_SHOWN })}
                </button>
              )}
              <button type="button" onClick={() => (setOpen(false), setAll(false))}>
                {tx("documents.warnings.hide")}
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={false}
            className="flex items-center gap-2.5 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-start text-sm"
          >
            <AlertTriangle className="size-4 shrink-0 text-danger" />
            <span className="flex-1 font-medium">{tr("units.documentWarnings", { count: real.length })}</span>
            <span className="text-xs font-medium text-accent">{tx("common.show")}</span>
          </button>
        ))}
      {dream.length > 0 && (
        <div className="rounded-xl bg-surface-2 text-xs text-muted">
          <button type="button" onClick={() => setDreamOpen((o) => !o)} aria-expanded={dreamOpen} className="flex w-full items-center gap-2 px-3 py-2 text-start">
            <Info className="size-3.5 shrink-0" />
            <span className="flex-1">{tr("documents.warnings.dreamNotes", { count: dream.length })}</span>
            <ChevronDown className={cn("size-3.5 transition-transform", dreamOpen && "rotate-180")} />
          </button>
          {dreamOpen && (
            <ul className="flex flex-col gap-1.5 px-3 pb-2.5">
              {dream.map((w) => (
                <li key={w.key}>
                  <button type="button" onClick={() => review(w)} className="text-start hover:text-ink">
                    <span className="font-medium">{w.title}</span>
                    {w.subtitle && <span> · {w.subtitle}</span>}
                    <span className="block">{w.detail}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
