"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { Clock4, MoonStar } from "lucide-react";
import { JETLAG_DISCLAIMER, jetLagLabel, jetLagTip, type JetLag } from "@/lib/jetlag";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

/** "+5h east · ~5 days to adjust" — only for shifts of 3h or more. Icon + label, never colour alone. */
export function JetLagChip({ jetlag, onPhoto, className, from, short }: { jetlag: JetLag | null | undefined; onPhoto?: boolean; className?: string; from?: string; short?: boolean }) {
  const t = useTranslations();
  if (!jetlag || jetlag.severity === "none") return null;
  const strong = jetlag.severity === "strong";
  const Icon = strong ? MoonStar : Clock4;
  return (
    <Tooltip
      content={
        <span className="block max-w-64 font-normal">
          {from ? `${tr("jetlag.from", { place: from })} ` : ""}
          {jetLagTip(jetlag)} <span className="opacity-70">{JETLAG_DISCLAIMER}</span>
        </span>
      }
    >
      <span
        tabIndex={0}
        className={cn(
          "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium",
          onPhoto ? "bg-black/45 text-white backdrop-blur-md" : strong ? "bg-danger-soft text-ink" : "bg-planned-soft text-ink",
          className,
        )}
      >
        <Icon className={cn("size-3.5", !onPhoto && (strong ? "text-danger" : "text-[#b57a14] dark:text-planned"))} />
        <span className="sr-only">{strong ? t("jetlag.strong") : t("jetlag.moderate")}</span>
        {short ? (
          // On a narrow screen only the shift itself fits; the tooltip has the rest.
          <>
            {jetLagLabel(jetlag).split(" · ")[0]}
            <span className="max-sm:hidden">· {jetLagLabel(jetlag).split(" · ")[1]}</span>
          </>
        ) : (
          jetLagLabel(jetlag)
        )}
      </span>
    </Tooltip>
  );
}
