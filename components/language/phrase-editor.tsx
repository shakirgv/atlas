"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PHRASE_CATEGORIES } from "@/lib/language/catalog";
import type { PhraseDraft } from "@/lib/language/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/misc";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { VerificationLabel } from "./phrase-bits";

export function PhraseFields({ value, onChange, lang, compact }: { value: PhraseDraft; onChange: (v: PhraseDraft) => void; lang: string; compact?: boolean }) {
  const t = useTranslations();
  const set = (k: keyof PhraseDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className={cn("grid gap-3", compact ? "sm:grid-cols-2" : "")}>
      <Field label={t("language.editor.english")}>
        <Input value={value.english} onChange={set("english")} maxLength={500} />
      </Field>
      <Field label={t("language.editor.localText")}>
        <Input value={value.local_text} onChange={set("local_text")} lang={lang} maxLength={500} className="text-lg" />
      </Field>
      <Field label={t("language.editor.transliteration")}>
        <Input value={value.transliteration ?? ""} onChange={set("transliteration")} maxLength={500} />
      </Field>
      <Field label={t("common.category")}>
        <NativeSelect value={value.category} onChange={set("category")}>
          {PHRASE_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field label={t("common.notes")} hint={t("language.editor.usage")} className={compact ? "sm:col-span-2" : ""}>
        <Textarea value={value.notes ?? ""} onChange={set("notes")} rows={2} maxLength={1000} />
      </Field>
    </div>
  );
}

export const emptyDraft = (category = "Custom"): PhraseDraft => ({ english: "", local_text: "", transliteration: null, category, notes: null, source: "manual" });

export function PhraseDialog({
  open,
  onOpenChange,
  title,
  initial,
  lang,
  onSave,
  saving,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  initial: PhraseDraft;
  lang: string;
  onSave: (d: PhraseDraft) => void;
  saving: boolean;
}) {
  const t = useTranslations();
  const [draft, setDraft] = useState(initial);
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button disabled={saving || !draft.english.trim() || !draft.local_text.trim()} onClick={() => onSave(draft)}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      {draft.source === "ai" && <VerificationLabel phrase={{ source: "ai", verified: false }} className="mb-3" />}
      <PhraseFields value={draft} onChange={setDraft} lang={lang} />
    </ResponsiveDialog>
  );
}

/**
 * Review list for proposed phrases: tick, edit, then confirm. Nothing is saved before onConfirm.
 */
export function DraftReviewList({
  drafts,
  onChange,
  selected,
  onSelect,
  lang,
}: {
  drafts: PhraseDraft[];
  onChange: (i: number, d: PhraseDraft) => void;
  selected: boolean[];
  onSelect: (i: number, v: boolean) => void;
  lang: string;
}) {
  const t = useTranslations();
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <ul className="divide-y divide-border">
      {drafts.map((d, i) => (
        <li key={i} className="py-3">
          <div className="flex items-start gap-3">
            <Checkbox checked={selected[i]} onCheckedChange={(v) => onSelect(i, v === true)} aria-label={t("language.editor.include", { phrase: d.english })} className="mt-1" />
            <div className="min-w-0 flex-1">
              {editing === i ? (
                <PhraseFields value={d} onChange={(v) => onChange(i, v)} lang={lang} compact />
              ) : (
                <>
                  <p className="text-xs text-muted">
                    {d.category} · {d.english}
                  </p>
                  <p lang={lang} className="text-lg font-medium">
                    {d.local_text}
                  </p>
                  {d.transliteration && <p className="text-xs text-muted">{d.transliteration}</p>}
                  {d.notes && <p className="mt-0.5 text-xs text-muted">{d.notes}</p>}
                </>
              )}
              <div className="mt-1 flex items-center gap-2">
                <VerificationLabel phrase={{ source: d.source, verified: false }} />
                <Button variant="link" size="sm" onClick={() => setEditing(editing === i ? null : i)}>
                  {editing === i ? t("common.done") : t("common.edit")}
                </Button>
              </div>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
