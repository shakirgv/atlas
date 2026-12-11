"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { BadgeCheck, CalendarCheck, Check, ExternalLink, FileText, FileUp, Info, ListChecks, Loader2, Plus, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { addVisaFeeToBudget, applySuggestionDraft, markEntryVerified, saveEntryRequirement } from "@/actions/entry";
import { suggestionSourceText, suggestionText, visaSuggestion } from "@/lib/visa-suggestions";
import { DocumentDialog } from "@/components/forms/document-dialog";
import { countryFlag, countryName } from "@/lib/countries";
import { safeUrl } from "@/lib/country-info";
import { planningPrefs } from "@/lib/format";
import { fmtDate, todayIso } from "@/lib/dates";
import { applyByFromProcessing, ENTRY_STATUS_META, entryStatus, needsApplication, passportToLink, entryWarnings, IATA_TRAVEL_CENTRE, isEntryReady, parseChecklist, REQUIREMENT_META, requirementType, starterChecklist, suggestedApplyBy, validityRuleApplies, type ChecklistItem } from "@/lib/entry";
import { ENTRY_STATUSES, REQUIREMENT_TYPES, type EntryRequirement, type EntryStatus, type RequirementType, type ValidityRuleFrom } from "@/lib/types";
import type { EntryPatch } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { MoreDetails } from "@/components/forms/form-bits";
import { EntryReadyChip, EntryStatusChip, EntryWarningChip } from "./entry-chips";

type Draft = Pick<EntryRequirement, "allowed_stay_days" | "apply_by" | "applied_on" | "valid_from" | "valid_until" | "fee" | "fee_currency" | "official_url" | "notes" | "last_verified_on" | "document_id" | "validity_rule_months" | "validity_rule_from" | "validity_rule_passport"> & {
  requirement_type: RequirementType;
  status: EntryStatus;
  checklist: ChecklistItem[];
  processing_days: number | null;
  application_ref: string | null;
  expense_id: string | null;
  draft_source: string | null;
};

function toDraft(r: EntryRequirement | null | undefined): Draft {
  return {
    requirement_type: requirementType(r?.requirement_type),
    status: entryStatus(r?.status),
    allowed_stay_days: r?.allowed_stay_days ?? null,
    apply_by: r?.apply_by ?? null,
    applied_on: r?.applied_on ?? null,
    valid_from: r?.valid_from ?? null,
    valid_until: r?.valid_until ?? null,
    fee: r?.fee ?? null,
    fee_currency: r?.fee_currency ?? null,
    official_url: r?.official_url ?? null,
    notes: r?.notes ?? null,
    last_verified_on: r?.last_verified_on ?? null,
    document_id: r?.document_id ?? null,
    validity_rule_months: r?.validity_rule_months ?? null,
    validity_rule_from: r?.validity_rule_from ?? null,
    validity_rule_passport: r?.validity_rule_passport ?? null,
    checklist: parseChecklist(r?.checklist),
    processing_days: r?.processing_days ?? null,
    application_ref: r?.application_ref ?? null,
    expense_id: r?.expense_id ?? null,
    draft_source: r?.draft_source ?? null,
  };
}

export type EntryDocument = { id: string; title: string; type: string; expiry_date: string | null };

export function EntryTab({
  tripCountryId,
  tripId,
  countryCode,
  arrive,
  depart,
  requirement,
  passportCountry,
  passportExpiry,
  documents,
  suggestionsOn = true,
}: {
  tripCountryId: string;
  tripId?: string;
  countryCode?: string;
  arrive: string | null;
  depart: string | null;
  requirement: EntryRequirement | null | undefined;
  passportCountry: string | null;
  passportExpiry: string | null;
  documents: EntryDocument[];
  suggestionsOn?: boolean;
}) {
  const tx = useTranslations();
  const today = todayIso();
  // A single valid passport is linked by itself; with several, the one that expires last is preselected.
  const autoPassport = passportToLink(documents, depart ?? today);
  const [req, setReq] = useState<Draft>(() => {
    const d = toDraft(requirement);
    return d.document_id || !autoPassport ? d : { ...d, document_id: autoPassport.doc.id };
  });
  const autoLinked = !requirement?.document_id && autoPassport && req.document_id === autoPassport.doc.id;
  const linkedDoc = documents.find((d) => d.id === req.document_id) ?? null;
  // The expiry shown and checked is the linked passport's, when a passport is linked.
  const expiry = linkedDoc?.type === "passport" ? linkedDoc.expiry_date : passportExpiry;
  const [newItem, setNewItem] = useState("");
  const [pending, start] = useTransition();
  const warnings = entryWarnings(req, { arrive, depart, today, passportExpiry: expiry, passportCountry });
  const ready = isEntryReady(req, warnings);
  const passport = passportCountry?.trim() || null;
  const officialHref = safeUrl(req.official_url) ?? IATA_TRAVEL_CENTRE;
  const applyHint = suggestedApplyBy(req.requirement_type, arrive);
  const doneCount = req.checklist.filter((i) => i.done).length;

  const ruleApplies = validityRuleApplies(req, passport);
  const visaFree = req.requirement_type === "visa_free";
  const savedApplication = [req.apply_by, req.applied_on, req.valid_from, req.valid_until, req.fee, req.fee_currency, req.processing_days, req.application_ref].filter((v) => v != null && v !== "").length;
  const suggestion = req.requirement_type === "not_checked" ? visaSuggestion(passport, countryCode, suggestionsOn) : null;
  const fromProcessing = applyByFromProcessing(req.requirement_type, arrive, req.processing_days);
  const [visaPrompt, setVisaPrompt] = useState(false);
  const [visaDialog, setVisaDialog] = useState(false);
  const countryLabel = countryCode ? countryName(countryCode) : "";

  const takeDraft = () =>
    start(async () => {
      const res = await applySuggestionDraft(tripCountryId);
      if (!res.ok) return void toast.error(res.error);
      if (!suggestion) return;
      setReq((r) => ({ ...r, requirement_type: suggestion.type, allowed_stay_days: suggestion.days, draft_source: "suggestion", last_verified_on: null, status: r.status !== "not_checked" ? r.status : needsApplication(suggestion.type) || suggestion.type === "visa_on_arrival" ? "to_apply" : "not_needed" }));
      toast.success(tx("entry.visaSuggestion.copied"));
    });

  /** To apply → Applied → Approved (or Rejected). Approving asks for the visa itself. */
  const moveTo = (status: EntryStatus) => {
    const patch: Partial<Draft> = { status };
    if (status === "applied" && !req.applied_on) patch.applied_on = today;
    save(patch);
    if (status === "approved" && !documents.some((d) => d.id === req.document_id && d.type === "visa")) setVisaPrompt(true);
  };

  const addToBudget = () =>
    start(async () => {
      const res = await addVisaFeeToBudget(tripCountryId);
      if (!res.ok) return void toast.error(res.error);
      setReq((r) => ({ ...r, expense_id: res.data.expenseId }));
      toast.success(tx("entry.applicationTracking.added"));
    });

  /** Every field saves on its own; a failed save puts the old value back. `local` is what the server works out for itself. */
  const save = (patch: Partial<Draft>, local?: Partial<Draft>) => {
    const before = req;
    setReq({ ...req, ...patch, ...local });
    start(async () => {
      const res = await saveEntryRequirement(tripCountryId, patch as EntryPatch);
      if (!res.ok) {
        toast.error(res.error);
        setReq(before);
      }
    });
  };

  // Keep the automatic link once there is a saved requirement to hold it.
  const persistAuto = Boolean(requirement && autoLinked);
  useEffect(() => {
    // The draft already shows it; this only stores it.
    if (persistAuto && autoPassport) void saveEntryRequirement(tripCountryId, { document_id: autoPassport.doc.id } as EntryPatch);
    // Once, on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeType = (type: RequirementType) => {
    const patch: Partial<Draft> = { requirement_type: type };
    if (!req.checklist.length) patch.checklist = starterChecklist(type);
    // Sensible next status, only while I have not chosen one myself.
    if (req.status === "not_checked") {
      if (type === "visa_free") patch.status = "not_needed";
      if (type === "e_visa" || type === "visa_required" || type === "visa_on_arrival") patch.status = "to_apply";
    }
    save(patch);
  };

  const saveRule = (months: number | null, from: ValidityRuleFrom) => save({ validity_rule_months: months, validity_rule_from: months ? from : null }, { validity_rule_passport: months ? passport : null });
  const ruleFrom: ValidityRuleFrom = req.validity_rule_from === "arrival" ? "arrival" : "departure";

  const setChecklist = (checklist: ChecklistItem[]) => save({ checklist });
  const addItem = () => {
    const label = newItem.trim();
    if (!label) return;
    setChecklist([...req.checklist, { id: crypto.randomUUID(), label, done: false }]);
    setNewItem("");
  };

  const verify = () =>
    start(async () => {
      const res = await markEntryVerified(tripCountryId);
      if (!res.ok) return void toast.error(res.error);
      setReq((r) => ({ ...r, last_verified_on: res.data.date, draft_source: null }));
      toast.success(tx("entry.markedVerified"));
    });

  /** Text and date inputs commit on blur, so half-typed values are never saved. */
  const committed = (key: keyof Draft, type: "text" | "date" | "number" | "url" = "text", extra?: React.ComponentProps<typeof Input>) => (
    <Input
      key={String(req[key] ?? "")}
      type={type}
      defaultValue={(req[key] as string | number | null) ?? ""}
      onBlur={(e) => e.target.value !== String(req[key] ?? "") && save({ [key]: e.target.value } as Partial<Draft>)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      {...extra}
    />
  );

  const applicationFields = (
    <>
          <Field label={tx("entry.applyByLabel")} htmlFor="entry-apply-by" hint={!req.apply_by && fromProcessing ? tx("entry.applicationTracking.fromProcessing", { date: fmtDate(fromProcessing), days: req.processing_days ?? 0, buffer: planningPrefs().visaBufferDays }) : !req.apply_by && applyHint ? tx("entry.suggestion", { date: fmtDate(applyHint) }) : undefined}>
            {committed("apply_by", "date", { id: "entry-apply-by" })}
            {!req.apply_by && !fromProcessing && applyHint && (
              <button type="button" onClick={() => save({ apply_by: applyHint })} className="min-h-9 self-start text-xs font-medium text-accent">
                {tx("cities.localInfo.use")} {fmtDate(applyHint, "dd MMM")}
              </button>
            )}
          </Field>
          <Field label={tx("entry.applicationTracking.processing")} htmlFor="entry-processing" hint={tx("entry.applicationTracking.processingHint")}>
            {committed("processing_days", "number", { id: "entry-processing", min: 1, max: 365, inputMode: "numeric", placeholder: tx("entry.applicationTracking.processingPlaceholder") })}
          </Field>
          <Field label={tx("entry.applicationTracking.reference")} htmlFor="entry-app-ref">
            {committed("application_ref", "text", { id: "entry-app-ref", autoComplete: "off" })}
          </Field>
          <Field label={tx("entry.appliedOn")} htmlFor="entry-applied">
            {committed("applied_on", "date", { id: "entry-applied" })}
          </Field>
          {!visaFree && <div className="hidden sm:block" />}
          <Field label={tx("entry.validFrom")} htmlFor="entry-from">
            {committed("valid_from", "date", { id: "entry-from" })}
          </Field>
          <Field label={tx("entry.validUntil")} htmlFor="entry-until">
            {committed("valid_until", "date", { id: "entry-until" })}
          </Field>
          <Field label={tx("entry.fee")} htmlFor="entry-fee">
            {committed("fee", "number", { id: "entry-fee", min: 0, step: "0.01", inputMode: "decimal" })}
          </Field>
          <Field label={tx("entry.feeCurrency")} htmlFor="entry-fee-cur">
            <Input
              key={req.fee_currency ?? ""}
              id="entry-fee-cur"
              defaultValue={req.fee_currency ?? ""}
              maxLength={3}
              placeholder="USD"
              className="uppercase"
              onBlur={(e) => e.target.value.toUpperCase() !== (req.fee_currency ?? "") && save({ fee_currency: e.target.value.toUpperCase() })}
            />
          </Field>
          {Boolean(req.fee) && (
            <div className="flex items-center sm:col-span-2">
              {req.expense_id ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <Check className="size-3.5 text-visited" /> {tx("entry.applicationTracking.inBudget")}
                </span>
              ) : (
                <Button variant="secondary" size="sm" onClick={addToBudget} disabled={pending}>
                  <Wallet /> {tx("entry.applicationTracking.addToBudget")}
                </Button>
              )}
            </div>
          )}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      {warnings.some((w) => w.id === "recheck") && (
        <div role="status" className="flex flex-col gap-3 rounded-xl bg-planned-soft p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">
            <span className="font-semibold">{tx("entry.reverifyTitle")}</span>{" "}
            {req.last_verified_on ? tx("entry.reverifyLast", { date: fmtDate(req.last_verified_on) }) : tx("entry.reverifyNever")}
          </p>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" size="sm" asChild>
              <a href={officialHref} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> {tx("entry.officialSource")}
              </a>
            </Button>
            <Button size="sm" onClick={verify} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <CalendarCheck />} {tx("entry.markVerified")}
            </Button>
          </div>
        </div>
      )}
      <section className="card flex flex-col gap-3 p-5" aria-label={tx("entry.summary")}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {passport ? (
              <p className="font-display text-lg font-semibold">
                Requirements for passport: {countryFlag(passport)} {countryName(passport)}
              </p>
            ) : (
              <p className="text-sm">
                <span className="font-medium">{tx("entry.whichPassport")}</span>{" "}
                <Link href="/settings/account#home" className="font-medium text-accent">
                  {tx("entry.setPassport")}
                </Link>
              </p>
            )}
            <p className="mt-0.5 text-xs text-muted">
              {tx("entry.notPrefilled")}
              {req.last_verified_on ? ` Last verified ${fmtDate(req.last_verified_on)}.` : " Not verified yet."}
            </p>
            {expiry && <p className="mt-0.5 text-xs text-muted">Your passport expires {fmtDate(expiry)}.</p>}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" size="sm" asChild>
              <a href={officialHref} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> {tx("entry.checkOfficial")}
              </a>
            </Button>
            <Button size="sm" onClick={verify} disabled={pending || req.last_verified_on === today}>
              {pending ? <Loader2 className="animate-spin" /> : <CalendarCheck />} {req.last_verified_on === today ? tx("entry.verifiedToday") : tx("entry.markVerified")}
            </Button>
          </div>
        </div>
        {suggestion && (
          <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3 text-sm text-muted sm:flex-row sm:items-center sm:justify-between" data-testid="entry-suggestion">
            <p>
              <span className="font-medium text-ink/80">{suggestionText(suggestion)}</span>
              <span className="block text-xs">{suggestionSourceText(suggestion)}. A hint only: confirm it with an official source.</span>
            </p>
            <Button variant="secondary" size="sm" onClick={takeDraft} disabled={pending} className="shrink-0">
              {tx("entry.visaSuggestion.useDraft")}
            </Button>
          </div>
        )}
        {req.draft_source && (
          <p className="flex items-start gap-2 rounded-xl bg-planned-soft p-3 text-sm">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="font-medium">{tx("entry.visaSuggestion.draftTitle")}</span> Check an official source, save its link below, then mark it as verified. Until then it can&rsquo;t be Ready.
            </span>
          </p>
        )}
        {needsApplication(req.requirement_type) && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={tx("entry.applicationTracking.status")}>
            {(["to_apply", "applied", "approved", "rejected"] as const).map((st) => (
              <Button key={st} size="sm" variant={req.status === st ? "primary" : "secondary"} aria-pressed={req.status === st} onClick={() => req.status !== st && moveTo(st)} disabled={pending}>
                {ENTRY_STATUS_META[st].label}
              </Button>
            ))}
          </div>
        )}
        {visaPrompt && (
          <div className="flex flex-col gap-2 rounded-xl bg-visited-soft p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>
              <span className="font-medium">{tx("entry.applicationTracking.approvedTitle")}</span> Upload the visa so it&rsquo;s with your documents and linked here.
            </p>
            <Button size="sm" onClick={() => setVisaDialog(true)} className="shrink-0" data-testid="upload-visa">
              <FileUp /> {tx("entry.applicationTracking.uploadVisa")}
            </Button>
          </div>
        )}
        {visaDialog && (
          <DocumentDialog
            open
            onOpenChange={setVisaDialog}
            preset={{ type: "visa", title: countryLabel ? tx("entry.applicationTracking.visaTitle", { country: countryLabel }) : tx("enums.expenseCategory.visa"), tripId, tripCountryId }}
            onSaved={(id) => {
              setVisaPrompt(false);
              save({ document_id: id });
            }}
          />
        )}
        <div className="flex flex-wrap items-center gap-1.5" aria-label={tx("entry.entryStatus")}>
          <EntryStatusChip status={req.status} />
          {ready && <EntryReadyChip />}
          {warnings.map((w) => (
            <EntryWarningChip key={w.id} warning={w} />
          ))}
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="card flex flex-col gap-4 p-5" aria-label={tx("entry.requirementLabel")}>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <ShieldCheck className="size-5 text-accent" /> {tx("entry.requirementLabel")}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx("common.type")} htmlFor="entry-type">
              <NativeSelect id="entry-type" value={req.requirement_type} onChange={(e) => changeType(e.target.value as RequirementType)}>
                {REQUIREMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {REQUIREMENT_META[t].label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={tx("entry.table.colStatus")} htmlFor="entry-status">
              <NativeSelect id="entry-status" value={req.status} onChange={(e) => save({ status: e.target.value as EntryStatus })}>
                {ENTRY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ENTRY_STATUS_META[s].label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label={tx("entry.allowedStay")} htmlFor="entry-stay">
              {committed("allowed_stay_days", "number", { id: "entry-stay", min: 1, inputMode: "numeric", placeholder: "e.g. 30" })}
            </Field>
            {!visaFree && applicationFields}
          </div>
          {visaFree && (
            <MoreDetails label={savedApplication ? tx("entry.applicationSaved", { count: savedApplication }) : tx("entry.application")}>
              <div className="grid gap-3 sm:grid-cols-2">{applicationFields}</div>
            </MoreDetails>
          )}
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Field label={tx("entry.officialSource")} htmlFor="entry-url" hint={tx("entry.officialSourceHint")}>
              {committed("official_url", "url", { id: "entry-url", placeholder: "https://" })}
            </Field>
            <div className="flex flex-col gap-1.5" data-testid="entry-last-verified">
              <p className="text-[13px] font-medium text-ink/90">{tx("entry.lastVerified")}</p>
              <p className="flex h-10 items-center text-sm max-md:h-11">{req.last_verified_on ? fmtDate(req.last_verified_on) : <span className="text-muted">{tx("entry.notVerified")}</span>}</p>
            </div>
          </div>
          <Field
            label={tx("entry.validityRule")}
            htmlFor="entry-rule-months"
            hint={
              !passport
                ? tx("entry.ruleNeedsPassport")
                : ruleApplies
                  ? tx("entry.ruleFor", { country: countryName(passport) })
                  : req.validity_rule_months && req.validity_rule_passport
                    ? tx("entry.ruleOtherPassport", { months: req.validity_rule_months, country: countryName(req.validity_rule_passport.trim()) })
                    : tx("entry.ruleHint")
            }
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                key={`${ruleApplies ? req.validity_rule_months : ""}`}
                id="entry-rule-months"
                type="number"
                min={1}
                max={24}
                inputMode="numeric"
                placeholder={tx("entry.noRule")}
                aria-label={tx("entry.monthsNeeded")}
                disabled={!passport}
                defaultValue={ruleApplies ? (req.validity_rule_months ?? "") : ""}
                onBlur={(e) => {
                  const months = e.target.value ? Number(e.target.value) : null;
                  if (months !== (ruleApplies ? req.validity_rule_months : null)) saveRule(months, ruleFrom);
                }}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              />
              <NativeSelect aria-label={tx("entry.countedFrom")} value={ruleFrom} disabled={!ruleApplies} onChange={(e) => saveRule(req.validity_rule_months, e.target.value as ValidityRuleFrom)}>
                <option value="departure">{tx("entry.afterDeparture")}</option>
                <option value="arrival">{tx("entry.afterArrival")}</option>
              </NativeSelect>
            </div>
          </Field>
          <Field label={tx("common.notes")} htmlFor="entry-notes">
            <Textarea key={req.notes ?? ""} id="entry-notes" rows={3} defaultValue={req.notes ?? ""} onBlur={(e) => e.target.value !== (req.notes ?? "") && save({ notes: e.target.value })} />
          </Field>
        </section>

        <div className="flex min-w-0 flex-col gap-5">
          <section className="card flex flex-col gap-3 p-5" aria-label={tx("entry.checklist")}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <ListChecks className="size-5 text-accent" /> {tx("entry.checklist")}
              </h2>
              {req.checklist.length > 0 && (
                <span className="num text-sm text-muted">
                  {doneCount}/{req.checklist.length}
                </span>
              )}
            </div>
            {req.checklist.length ? (
              <ul className="flex flex-col gap-1">
                {req.checklist.map((item) => (
                  <li key={item.id} className="flex items-center gap-2">
                    <Checkbox
                      checked={item.done}
                      aria-label={tx("entry.itemDone", { item: item.label })}
                      onCheckedChange={(v) => setChecklist(req.checklist.map((i) => (i.id === item.id ? { ...i, done: v === true } : i)))}
                    />
                    <input
                      key={item.label}
                      defaultValue={item.label}
                      aria-label={tx("entry.itemName")}
                      onBlur={(e) => {
                        const label = e.target.value.trim();
                        if (label && label !== item.label) setChecklist(req.checklist.map((i) => (i.id === item.id ? { ...i, label } : i)));
                        else e.target.value = item.label;
                      }}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                      className={`min-h-10 min-w-0 flex-1 rounded-lg bg-transparent px-1 text-sm outline-none focus:bg-surface-2 ${item.done ? "text-muted line-through" : ""}`}
                    />
                    <button type="button" onClick={() => setChecklist(req.checklist.filter((i) => i.id !== item.id))} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={tx("entry.deleteItem", { item: item.label })}>
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <button type="button" onClick={() => setChecklist(starterChecklist(req.requirement_type))} className="self-start rounded-lg text-sm font-medium text-accent">
                {tx("entry.usualList")}
              </button>
            )}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addItem();
              }}
            >
              <Input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder={tx("entry.addAnItem")} aria-label={tx("entry.newChecklistItem")} />
              <Button type="submit" variant="secondary" size="icon" aria-label={tx("common.addItem")} disabled={!newItem.trim()}>
                <Plus />
              </Button>
            </form>
          </section>

          <section className="card flex flex-col gap-3 p-5" aria-label={tx("entry.linkedDocument")}>
            <h2 className="flex items-center gap-2 text-xl font-semibold">
              <FileText className="size-5 text-accent" /> {tx("entry.linkedDocument")}
            </h2>
            <NativeSelect value={req.document_id ?? ""} onChange={(e) => save({ document_id: e.target.value || null })} aria-label={tx("entry.linkedDocument")}>
              <option value="">{tx("common.none")}</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </NativeSelect>
            {autoLinked && <p className="text-xs text-muted">{autoPassport!.several ? tx("entry.passportPreselected") : tx("entry.passportAutoLinked")}</p>}
            {req.document_id ? (
              <Button variant="secondary" size="sm" asChild className="self-start">
                <Link href={`/documents?open=${req.document_id}`}>
                  <BadgeCheck /> {tx("entry.openDocument")}
                </Link>
              </Button>
            ) : (
              !documents.length && <p className="text-xs text-muted">{tx("entry.uploadVisaHint")}</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
