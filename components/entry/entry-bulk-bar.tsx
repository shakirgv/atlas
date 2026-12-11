"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, X } from "lucide-react";
import { toast } from "sonner";
import { bulkSaveEntries, restoreEntries } from "@/actions/entry";
import { ENTRY_STATUS_META, REQUIREMENT_META, type EntryRow } from "@/lib/entry";

import { describeBulk } from "@/lib/entry-table";
import { ENTRY_STATUSES, REQUIREMENT_TYPES } from "@/lib/types";
import type { EntryBulkPatch } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Field, Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { SubmitButton } from "@/components/forms/form-bits";

const KEEP = "__keep";

/** The bar under Visas & entry while countries are ticked: one change for all of them, confirmed first, with Undo. */
export function EntryBulkBar({ rows, onClear }: { rows: EntryRow[]; onClear: () => void }) {
  const tx = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(KEEP);
  const [status, setStatus] = useState(KEEP);
  const [stay, setStay] = useState("");
  const [url, setUrl] = useState("");
  const [verify, setVerify] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();

  const patch: EntryBulkPatch = {
    ...(type !== KEEP ? { requirement_type: type as EntryBulkPatch["requirement_type"] } : {}),
    ...(status !== KEEP ? { status: status as EntryBulkPatch["status"] } : {}),
    ...(stay.trim() ? { allowed_stay_days: stay.trim() } : {}),
    ...(url.trim() ? { official_url: url.trim() } : {}),
    ...(verify ? { verify: true as const } : {}),
  };
  const changes = describeBulk(patch);

  const apply = () =>
    start(async () => {
      const res = await bulkSaveEntries(
        rows.map((r) => r.tripCountryId),
        patch,
      );
      if (!res.ok) return void toast.error(res.error);
      setConfirming(false);
      setOpen(false);
      onClear();
      const { before, skipped } = res.data;
      if (skipped.length) toast.warning(tx("entry.bulk.skipped", { countries: skipped.join(", ") }));
      toast.success(tx("entry.entryBulkBar.updated", { countries: tr("units.countries", { count: before.length }) }), {
        action: {
          label: tx("common.undo"),
          onClick: async () => {
            const undo = await restoreEntries(before);
            if (!undo.ok) return void toast.error(undo.error);
            toast.success(tx("entry.bulk.undone"));
            router.refresh();
          },
        },
      });
      router.refresh();
    });

  return (
    <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border bg-surface px-4 py-3">
      <span className="text-sm font-medium">{tr("units.countries", { count: rows.length })} selected</span>
      <div className="ml-auto flex gap-2">
        <Button variant="ghost" size="sm" onClick={onClear}>
          <X /> {tx("common.clear")}
        </Button>
        <Button size="sm" onClick={() => setOpen(true)}>
          {tx("entry.bulk.edit")}
        </Button>
      </div>
      {open && (
        <ResponsiveDialog
          open
          onOpenChange={setOpen}
          title={tx("countries.editDialog.title", { name: tr("units.countries", { count: rows.length }) })}
          description={tx("entry.bulk.dialogDescription")}
          footer={
            <Button onClick={() => setConfirming(true)} disabled={!changes.length}>
              {tx("entry.bulk.review")}
            </Button>
          }
        >
          <div className="grid gap-3 pb-2 sm:grid-cols-2">
            <Field label={tx("entry.requirementLabel")} htmlFor="bulk-type">
              <Combobox id="bulk-type" value={type} onChange={setType} options={[{ value: KEEP, label: tx("entry.bulk.keep") }, ...REQUIREMENT_TYPES.map((t) => ({ value: t, label: REQUIREMENT_META[t].label }))]} placeholder={tx("entry.bulk.keep")} searchPlaceholder={tx("common.search")} emptyText={tx("entry.entryBulkBar.noMatch")} />
            </Field>
            <Field label={tx("entry.allowedStay")} htmlFor="bulk-stay">
              <Input id="bulk-stay" type="number" min={1} inputMode="numeric" placeholder={tx("entry.bulk.keep")} value={stay} onChange={(e) => setStay(e.target.value)} />
            </Field>
            <Field label={tx("entry.table.colStatus")} htmlFor="bulk-status">
              <Combobox id="bulk-status" value={status} onChange={setStatus} options={[{ value: KEEP, label: tx("entry.bulk.keep") }, ...ENTRY_STATUSES.map((s) => ({ value: s, label: ENTRY_STATUS_META[s].label }))]} placeholder={tx("entry.bulk.keep")} searchPlaceholder={tx("common.search")} emptyText={tx("entry.entryBulkBar.noMatch")} />
            </Field>
            <Field label={tx("entry.officialSource")} htmlFor="bulk-url">
              <Input id="bulk-url" type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
            </Field>
            <label className="flex min-h-11 items-center gap-2.5 text-sm sm:col-span-2">
              <Checkbox checked={verify} onCheckedChange={(v) => setVerify(v === true)} />
              <CalendarCheck className="size-4 text-accent" /> {tx("entry.markVerified")}
            </label>
          </div>
        </ResponsiveDialog>
      )}
      {confirming && (
        <ResponsiveDialog
          open
          onOpenChange={setConfirming}
          title={tx("entry.entryBulkBar.change", { countries: tr("units.countries", { count: rows.length }) })}
          description={changes.join(" · ")}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                {tx("common.cancel")}
              </Button>
              <SubmitButton pending={pending} onClick={apply}>
                Apply to {tr("units.countries", { count: rows.length })}
              </SubmitButton>
            </>
          }
        >
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto pb-2 text-sm" aria-label={tx("entry.bulk.affected")}>
            {rows.map((r) => (
              <li key={r.tripCountryId} className="flex items-center gap-2">
                <span aria-hidden>{r.flag}</span> {r.name}
                <span className="truncate text-xs text-muted">{r.tripTitle}</span>
              </li>
            ))}
          </ul>
        </ResponsiveDialog>
      )}
    </div>
  );
}
