"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getDocumentUrl } from "@/actions/documents";
import { logDocumentAction } from "@/actions/document-activity";
import { fmtDate, todayIso } from "@/lib/dates";
import { WATERMARK_PURPOSES, watermarkText } from "@/lib/watermark-text";
import type { DocumentRow } from "@/lib/types";
import { VAULT_LOCKED } from "@/lib/vault-mask";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { FilterChip } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

const CUSTOM = "custom";
const PURPOSE_KEY: Record<(typeof WATERMARK_PURPOSES)[number], "visa" | "hotel" | "rental" | "bank" | "notForTravel"> = {
  "For visa application only": "visa",
  "For hotel check-in only": "hotel",
  "For car rental only": "rental",
  "For bank / identity check only": "bank",
  "Copy: not valid for travel": "notForTravel",
};
/** The purposes are stored ids in English; the chip and the watermark use the interface language. */
const purposeLabel = (p: string) => (p in PURPOSE_KEY ? tr(`documents.watermark.${PURPOSE_KEY[p as keyof typeof PURPOSE_KEY]}`) : p);

/**
 * "Watermarked copy": the file is fetched through its 5-minute link and stamped in this browser with a
 * diagonal, repeated line such as "For hotel check-in only · 10 Dec 2026". The stored original is unchanged.
 */
export function WatermarkDialog({ doc, onOpenChange, onLocked }: { doc: DocumentRow; onOpenChange: (o: boolean) => void; onLocked: () => void }) {
  const t = useTranslations();
  const [purpose, setPurpose] = useState<string>(WATERMARK_PURPOSES[0]);
  const [custom, setCustom] = useState("");
  const [pending, start] = useTransition();
  const label = purpose === CUSTOM ? custom.trim() : purposeLabel(purpose);
  const text = watermarkText(label || t("documents.watermark.defaultText"), fmtDate(todayIso()));

  const make = () =>
    start(async () => {
      const res = await getDocumentUrl(doc.id);
      if (!res.ok) {
        if (res.error === VAULT_LOCKED) return void onLocked();
        return void toast.error(res.error);
      }
      try {
        const { makeWatermarkedCopy, saveBlob } = await import("@/lib/watermark-client");
        const copy = await makeWatermarkedCopy(res.data.url, { name: res.data.name, mime: res.data.mime, title: doc.title }, text);
        saveBlob(copy.blob, copy.name);
        void logDocumentAction(doc.id, "watermarked", label || t("documents.watermark.defaultText"));
        toast.success(t("documents.watermark.saved"));
        onOpenChange(false);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : t("documents.watermark.failed"));
      }
    });

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("documents.watermark.action")}
      description={t("documents.watermark.description")}
      footer={
        <Button onClick={make} disabled={pending || (purpose === CUSTOM && !custom.trim())}>
          {pending ? <Loader2 className="animate-spin" /> : <Download />} {t("documents.watermark.save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("documents.watermark.purpose")}>
          {WATERMARK_PURPOSES.map((p) => (
            <FilterChip key={p} active={purpose === p} onClick={() => setPurpose(p)}>
              {purposeLabel(p)}
            </FilterChip>
          ))}
          <FilterChip active={purpose === CUSTOM} onClick={() => setPurpose(CUSTOM)}>
            {t("documents.watermark.own")}
          </FilterChip>
        </div>
        {purpose === CUSTOM && (
          <Field label={t("documents.watermark.text")} htmlFor="wm-text">
            <Input id="wm-text" value={custom} maxLength={60} onChange={(e) => setCustom(e.target.value)} placeholder={t("documents.watermark.textPlaceholder")} autoFocus />
          </Field>
        )}
        <div className="relative grid h-28 place-items-center overflow-hidden rounded-xl border border-border bg-surface-2" aria-hidden>
          <div className="absolute inset-0 flex -rotate-[30deg] scale-150 flex-col justify-center gap-5 text-[11px] font-bold text-danger/30">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="whitespace-nowrap">
                {`${text}     ${text}     ${text}`}
              </span>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted">{t("documents.watermark.note")}</p>
      </div>
    </ResponsiveDialog>
  );
}
