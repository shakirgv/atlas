"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useRef, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { FileUp, Paperclip, X } from "lucide-react";
import { attachDocumentFile, createDocument, replaceDocument, updateDocument } from "@/actions/documents";
import { setPassportCountry } from "@/actions/settings";
import { ruleOf } from "@/lib/document-types";
import { insuranceDetails } from "@/lib/document-details";
import { canReadMrz } from "@/lib/mrz-ocr";
import { pdfPageCount } from "@/lib/pdf-text";
import { MrzAutofill } from "@/components/documents/mrz-autofill";
import { documentSchema, type z } from "@/lib/validation";
import { DOCUMENT_TYPES, type DocumentRow } from "@/lib/types";
import { DOCUMENT_TYPE_META } from "@/lib/icons";
import { MAX_UPLOAD_BYTES } from "@/lib/config";
import { DOCUMENT_ACCEPT, uploadDocumentFile } from "@/lib/upload";
import { SENSITIVE_TYPES } from "@/lib/vault-mask";
import { Switch } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "./date-picker";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useWorkspace } from "@/components/shell/workspace";
import { MoreDetails, SubmitButton } from "./form-bits";

type In = z.input<typeof documentSchema>;
/** The "none" choice of a Combobox: an empty value would be matched by its text instead. */
const NONE = "__none";
type Out = z.output<typeof documentSchema>;

function fmtSize(n: number) {
  return n > 1024 * 1024 ? tr("units.megabytes", { value: (n / 1024 / 1024).toFixed(1) }) : tr("units.kilobytes", { value: Math.ceil(n / 1024) });
}

/** How a new document starts when opened for one slot, such as "Travel insurance" for a trip. */
export type DocumentPreset = { type?: string; title?: string; tripId?: string; tripCountryId?: string };

export function DocumentDialog({
  open,
  onOpenChange,
  document,
  preset,
  onSaved,
  replaces,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  document?: DocumentRow | null;
  preset?: DocumentPreset;
  /** Called with the document's id once it and its file are saved. */
  onSaved?: (id: string) => void;
  /** "Replace with new version": a new document, prefilled from this one, that archives it once saved. */
  replaces?: DocumentRow | null;
}) {
  const tx = useTranslations();
  const ws = useWorkspace();
  const [pendingCountry, setPendingCountry] = useState<string | null>(null);
  const [mrzKey, setMrzKey] = useState(0);
  const from = replaces ?? null;
  const [pending, start] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const form = useForm<In, unknown, Out>({
    resolver: zodResolver(documentSchema),
    values: {
      title: document?.title ?? from?.title ?? preset?.title ?? "",
      type: (document?.type as Out["type"]) ?? (from?.type as Out["type"] | undefined) ?? (preset?.type as Out["type"] | undefined) ?? "passport",
      trip_id: document?.trip_id ?? from?.trip_id ?? preset?.tripId ?? (ws.isAll || from ? "" : (ws.activeTripId ?? "")),
      trip_country_id: document?.trip_country_id ?? from?.trip_country_id ?? preset?.tripCountryId ?? "",
      issue_date: document?.issue_date ?? "",
      expiry_date: document?.expiry_date ?? "",
      reference_no: document?.reference_no ?? "",
      insurer: insuranceDetails((document as { details?: unknown } | null | undefined)?.details).insurer ?? "",
      hotline: insuranceDetails((document as { details?: unknown } | null | undefined)?.details).hotline ?? "",
      notes: document?.notes ?? from?.notes ?? "",
      sensitive: document?.sensitive ?? from?.sensitive ?? SENSITIVE_TYPES.includes(preset?.type ?? "passport"),
    },
  });
  const { register, handleSubmit, control, watch, setValue, formState } = form;
  const tripId = watch("trip_id");
  const type = watch("type");
  const rule = ruleOf(type);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) return void toast.error(tx("documents.form.tooLarge"));
    if (!/\.(pdf|jpe?g|png|heic|heif|docx)$/i.test(f.name)) return void toast.error(tx("documents.form.wrongType"));
    setFile(f);
    if (!watch("title")) setValue("title", f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  };

  const onSubmit = handleSubmit((values) =>
    start(async () => {
      if (from && !file) return void toast.error(tx("documents.replace.chooseFile"));
      let id = document?.id;
      if (document) {
        const res = await updateDocument(document.id, values);
        if (!res.ok) return void toast.error(res.error);
      } else {
        const res = await createDocument(values);
        if (!res.ok) return void toast.error(res.error);
        id = res.data.id;
      }
      if (file && id) {
        try {
          const [uploaded, pages] = await Promise.all([uploadDocumentFile(ws.userId, id, file), /\.pdf$/i.test(file.name) || file.type === "application/pdf" ? pdfPageCount(file) : Promise.resolve(1)]);
          const res = await attachDocumentFile(id, { ...uploaded, pages });
          if (!res.ok) throw new Error(res.error);
        } catch (e) {
          return void toast.error(e instanceof Error ? e.message : tx("common.uploadFailed"));
        }
      }
      if (from && id) {
        const res = await replaceDocument(from.id, id);
        if (!res.ok) return void toast.error(res.error);
      }
      if (pendingCountry) {
        const res = await setPassportCountry(pendingCountry);
        if (!res.ok) toast.error(res.error);
        setPendingCountry(null);
      }
      toast.success(from ? tx("documents.replace.saved") : document ? tx("documents.form.updated") : tx("documents.form.saved"));
      setFile(null);
      if (id) onSaved?.(id);
      onOpenChange(false);
    }),
  );

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={from ? tx("documents.replace.action") : document ? tx("documents.form.editTitle") : tx("documents.form.uploadTitle")}
      description={from ? tx("documents.form.archiveOld", { title: from.title }) : document ? undefined : tx("documents.form.description")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {tx("common.cancel")}
          </Button>
          <SubmitButton form="document-form" pending={pending}>
            {from ? tx("documents.replace.save") : document ? tx("common.saveChanges") : tx("documents.form.save")}
          </SubmitButton>
        </>
      }
    >
      <form id="document-form" onSubmit={onSubmit} className="flex flex-col gap-4 pb-2">
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), inputRef.current?.click())}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            "flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border bg-surface-2 px-4 py-3 text-sm transition-colors hover:border-accent/50",
            over && "border-accent bg-accent-soft",
          )}
        >
          {file ? (
            <>
              <Paperclip className="size-5 text-accent" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{file.name}</span>
                <span className="text-xs text-muted">{fmtSize(file.size)}</span>
              </span>
              <button type="button" aria-label={tx("documents.form.removeFile")} onClick={(e) => (e.stopPropagation(), setFile(null))} className="text-muted">
                <X className="size-4" />
              </button>
            </>
          ) : (
            <>
              <FileUp className="size-5 text-accent" />
              <span className="text-muted">
                <span className="font-medium text-ink">{document?.file_name ? tx("documents.form.replaceFile") : tx("documents.form.dropFile")}</span> {tx("documents.form.orTap")}
                <span className="block text-xs">{tx("documents.form.formats")}{document?.file_name ? ` · ${tx("documents.form.currentFile", { name: document.file_name })}` : ""}</span>
              </span>
            </>
          )}
          <input ref={inputRef} type="file" hidden accept={DOCUMENT_ACCEPT} onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
        </div>
        {file && rule.mrz && canReadMrz(file) && (
          <MrzAutofill
            key={`${file.name}-${mrzKey}`}
            file={file}
            passportCountry={ws.settings?.passport_country ?? null}
            onConfirm={(v) => {
              if (v.number) setValue("reference_no", v.number, { shouldDirty: true });
              if (v.expiry) setValue("expiry_date", v.expiry, { shouldDirty: true });
              if (v.issue) setValue("issue_date", v.issue, { shouldDirty: true });
              setPendingCountry(v.setPassportCountry ? v.nationality : null);
              setMrzKey((k) => k + 1);
              toast.success(tx("documents.form.mrzFilled"));
            }}
          />
        )}
        <Field label={tx("common.title")} htmlFor="doc-title" error={formState.errors.title?.message}>
          <Input id="doc-title" placeholder={tx("enums.documentType.passport")} {...register("title")} />
        </Field>
        <Field label={tx("common.type")} htmlFor="doc-type">
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <Combobox
                id="doc-type"
                value={field.value}
                onChange={(v) => {
                  field.onChange(v);
                  if (!document) setValue("sensitive", SENSITIVE_TYPES.includes(v));
                }}
                options={DOCUMENT_TYPES.map((t) => {
                  const Icon = DOCUMENT_TYPE_META[t].icon;
                  return { value: t, label: DOCUMENT_TYPE_META[t].label, prefix: <Icon className="size-4 text-accent" /> };
                })}
                placeholder={tx("documents.form.pickType")}
                searchPlaceholder={tx("documents.form.searchTypes")}
                emptyText={tx("documents.form.noSuchType")}
              />
            )}
          />
        </Field>
        {rule.expiry === "recency" ? (
          <Field label={tx("documents.form.issueDate")} htmlFor="doc-issue-main" hint={tx("documents.form.recencyHint", { days: rule.recentDays ?? 30 })}>
            <Controller control={control} name="issue_date" render={({ field }) => <DatePicker id="doc-issue-main" clearable value={field.value ?? ""} onChange={field.onChange} />} />
          </Field>
        ) : rule.expiry === "expires" ? (
          <Field label={tx("documents.form.expiryDate")} htmlFor="doc-expiry" error={formState.errors.expiry_date?.message} hint={tx("documents.form.expiryHint")}>
            <Controller control={control} name="expiry_date" render={({ field }) => <DatePicker id="doc-expiry" clearable value={field.value ?? ""} onChange={field.onChange} />} />
          </Field>
        ) : null}
        <Controller
          control={control}
          name="sensitive"
          render={({ field }) => (
            <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-2 text-sm">
              <span>
                <span className="font-medium">{tx("documents.form.sensitive")}</span>
                <span className="block text-xs text-muted">{tx("documents.form.sensitiveHint")}</span>
              </span>
              <Switch checked={field.value ?? false} onCheckedChange={field.onChange} aria-label={tx("documents.form.sensitiveLabel")} />
            </label>
          )}
        />
        {type === "insurance" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={tx("documents.form.insurer")} htmlFor="doc-insurer" error={formState.errors.insurer?.message}>
              <Input id="doc-insurer" {...register("insurer")} autoComplete="off" />
            </Field>
            <Field label={tx("documents.form.hotline")} htmlFor="doc-hotline" error={formState.errors.hotline?.message} hint={tx("documents.form.hotlineHint")}>
              <Input id="doc-hotline" type="tel" inputMode="tel" {...register("hotline")} autoComplete="off" />
            </Field>
          </div>
        )}
        <MoreDetails defaultOpen={Boolean(document?.reference_no || document?.trip_id || from?.trip_id || watch("reference_no"))}>
          <div className="grid grid-cols-2 gap-3">
            {rule.expiry === "recency" ? (
              <Field label={tx("documents.form.expiryDate")} htmlFor="doc-expiry" error={formState.errors.expiry_date?.message}>
                <Controller control={control} name="expiry_date" render={({ field }) => <DatePicker id="doc-expiry" clearable value={field.value ?? ""} onChange={field.onChange} />} />
              </Field>
            ) : (
              <Field label={tx("documents.form.issueDate")} htmlFor="doc-issue">
                <Controller control={control} name="issue_date" render={({ field }) => <DatePicker id="doc-issue" clearable value={field.value ?? ""} onChange={field.onChange} />} />
              </Field>
            )}
            {rule.expiry === "none" && (
              <Field label={tx("documents.form.expiryDate")} htmlFor="doc-expiry" error={formState.errors.expiry_date?.message}>
                <Controller control={control} name="expiry_date" render={({ field }) => <DatePicker id="doc-expiry" clearable value={field.value ?? ""} onChange={field.onChange} />} />
              </Field>
            )}
            <Field label={type === "insurance" ? tx("documents.form.policyNumber") : tx("documents.form.reference")} htmlFor="doc-ref">
              <Input id="doc-ref" {...register("reference_no")} />
            </Field>
            <Field label={tx("common.trip")} htmlFor="doc-trip">
              <Controller
                control={control}
                name="trip_id"
                render={({ field }) => (
                  <Combobox
                    id="doc-trip"
                    value={field.value || NONE}
                    onChange={(v) => {
                      field.onChange(v === NONE ? "" : v);
                      setValue("trip_country_id", "");
                    }}
                    options={[{ value: NONE, label: tx("documents.form.notTripSpecific") }, ...ws.trips.map((t) => ({ value: t.id, label: t.title }))]}
                    placeholder={tx("documents.form.notTripSpecific")}
                    searchPlaceholder={tx("trips.toolbar.searchLabel")}
                    emptyText={tx("documents.form.noSuchTrip")}
                  />
                )}
              />
            </Field>
            <Field label={tx("common.country")} htmlFor="doc-country">
              <Controller
                control={control}
                name="trip_country_id"
                render={({ field }) => (
                  <Combobox
                    id="doc-country"
                    value={field.value || NONE}
                    onChange={(v) => field.onChange(v === NONE ? "" : v)}
                    disabled={!tripId}
                    options={[{ value: NONE, label: "—" }, ...ws.countries.filter((c) => c.trip_id === tripId).map((c) => ({ value: c.id, label: c.name, prefix: <span aria-hidden>{c.flag}</span> }))]}
                    placeholder="—"
                    searchPlaceholder={tx("common.searchCountries")}
                    emptyText={tx("documents.form.noSuchCountry")}
                  />
                )}
              />
            </Field>
          </div>
          <Field label={tx("common.notes")} htmlFor="doc-notes">
            <Textarea id="doc-notes" {...register("notes")} />
          </Field>
        </MoreDetails>
      </form>
    </ResponsiveDialog>
  );
}
