"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import Link from "next/link";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

/** Asks whether the printout may show money, then opens the printable plan. */
export function ExportDialog({ tripId, onOpenChange }: { tripId: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const [budget, setBudget] = useState(false);
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} title={t("trips.hero.exportPdf")} description={t("trips.exportDialog.description")}>
      <div className="flex flex-col gap-4 pb-2">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <Checkbox checked={budget} onCheckedChange={(v) => setBudget(v === true)} />
          {t("trips.exportDialog.includeBudget")}
        </label>
        <p className="text-xs text-muted">The next page has a Print button. Choose &ldquo;Save as PDF&rdquo; as the printer. It shows booking confirmation codes, so share the file with care.</p>
        <Button asChild>
          <Link href={`/trips/${tripId}/print${budget ? "?budget=1" : ""}`}>
            <FileDown /> {t("trips.exportDialog.open")}
          </Link>
        </Button>
      </div>
    </ResponsiveDialog>
  );
}
