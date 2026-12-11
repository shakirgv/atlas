"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AlertTriangle, Check, Loader2, ScanLine, X } from "lucide-react";
import { toast } from "sonner";
import type { MrzField, MrzRead } from "@/lib/mrz";
import { countryFlag, countryName, getCountry } from "@/lib/countries";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/misc";

/** What the dialog gets once the read is confirmed. The holder's name is shown for checking only: there is no field for it. */
export type MrzConfirmed = { number: string | null; expiry: string | null; issue: string | null; nationality: string | null; setPassportCountry: boolean };

/**
 * "Read details from the MRZ" in the upload dialog. Reads in the browser only (lib/mrz-ocr), shows what it found,
 * marks any field whose check digit failed, and changes nothing until "Use these details" is pressed.
 */
export function MrzAutofill({ file, passportCountry, onConfirm }: { file: File; passportCountry: string | null; onConfirm: (v: MrzConfirmed) => void }) {
  const t = useTranslations();
  const [state, setState] = useState<"idle" | "loading" | "reading" | "done" | "none">("idle");
  const [read, setRead] = useState<MrzRead | null>(null);
  const [setCountry, setSetCountry] = useState(false);

  const start = async () => {
    setState("loading");
    try {
      const { readMrz } = await import("@/lib/mrz-ocr");
      const res = await readMrz(file, (p) => setState(p));
      setRead(res);
      setSetCountry(Boolean(res?.nationality && getCountry(res.nationality) && !passportCountry));
      setState(res ? "done" : "none");
    } catch {
      // The message says what to do; the error itself may describe the file, so it isn't shown or logged.
      setState("none");
      toast.error(t("documents.mrz.failed"));
    }
  };

  if (state === "idle") {
    return (
      <Button type="button" variant="secondary" size="sm" onClick={start} className="self-start" data-testid="mrz-read">
        <ScanLine /> {t("documents.mrz.read")}
      </Button>
    );
  }
  if (state === "loading" || state === "reading") {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted" role="status">
        <Loader2 className="size-4 animate-spin" /> {state === "loading" ? t("documents.mrz.preparing") : t("documents.mrz.reading")}
      </p>
    );
  }
  if (state === "none" || !read) {
    return (
      <p className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted" role="status">
        No MRZ found. Try a sharper, straight photo of the page with the two lines of &lt;&lt;&lt; at the bottom.
        <Button type="button" variant="ghost" size="sm" onClick={() => setState("idle")}>
          {t("documents.mrz.tryAgain")}
        </Button>
      </p>
    );
  }

  const failed = new Set<MrzField>(read.failed);
  const nationalityKnown = read.nationality && getCountry(read.nationality);
  const rows: { field: MrzField | null; label: string; value: string }[] = [
    { field: "number", label: t("documents.mrz.number"), value: read.number ?? "—" },
    { field: "expiry", label: t("documents.form.expiryDate"), value: read.expiry ? fmtDate(read.expiry) : "—" },
    { field: null, label: t("documents.form.issueDate"), value: read.issue ? fmtDate(read.issue) : "Not in the MRZ: enter it from the page" },
    { field: "nationality", label: t("documents.mrz.nationality"), value: read.nationality ? (nationalityKnown ? `${countryFlag(read.nationality)} ${countryName(read.nationality)}` : read.nationality) : "—" },
    { field: "name", label: t("documents.mrz.holder"), value: [read.givenNames, read.surname].filter(Boolean).join(" ") || "—" },
  ];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-3" data-testid="mrz-result">
      <p className="text-sm font-medium">{t("documents.mrz.checkEach")}</p>
      <dl className="grid gap-1.5 text-sm">
        {rows.map((r) => {
          const bad = r.field !== null && failed.has(r.field);
          return (
            <div key={r.label} className={cn("flex items-start justify-between gap-3 rounded-lg px-2 py-1.5", bad ? "bg-danger-soft ring-1 ring-danger/40" : "bg-surface-2")} data-failed={bad || undefined}>
              <dt className="text-muted">{r.label}</dt>
              <dd className="text-right font-medium">
                {r.value}
                {bad && (
                  <span className="mt-0.5 flex items-center justify-end gap-1 text-xs font-normal text-danger">
                    <AlertTriangle className="size-3" /> {t("documents.mrz.checkDigitFailed")}
                  </span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {nationalityKnown && read.nationality !== passportCountry?.trim().toUpperCase() && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={setCountry} onCheckedChange={(v) => setSetCountry(v === true)} />
          {t("cities.localInfo.use")} {countryName(read.nationality!)} as my passport country in Settings
        </label>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => (setRead(null), setState("idle"))}>
          <X /> {t("documents.mrz.discard")}
        </Button>
        <Button type="button" size="sm" onClick={() => onConfirm({ number: read.number, expiry: read.expiry, issue: read.issue, nationality: read.nationality, setPassportCountry: setCountry && Boolean(nationalityKnown) })}>
          <Check /> {t("documents.mrz.use")}
        </Button>
      </div>
    </div>
  );
}
