"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, X } from "lucide-react";
import { toast } from "sonner";
import { bulkSaveEntries, restoreEntries } from "@/actions/entry";
import { ENTRY_STATUS_META, REQUIREMENT_META, type EntryRow } from "@/lib/entry";
import { pluralize } from "@/lib/plural";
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
      if (skipped.length) toast.warning(`Not marked as verified (drafts without an official source): ${skipped.join(", ")}`);
      toast.success(`Updated ${pluralize(before.length, "country")}`, {
        action: {
          label: "Undo",
          onClick: async () => {
            const undo = await restoreEntries(before);
            if (!undo.ok) return void toast.error(undo.error);
            toast.success("Change undone");
            router.refresh();
          },
        },
      });
      router.refresh();
    });

  return (
    <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border bg-surface px-4 py-3">
      <span className="text-sm font-medium">{pluralize(rows.length, "country")} selected</span>
      <div className="ml-auto flex gap-2">
        <Button variant="ghost" size="sm" onClick={onClear}>
          <X /> Clear
        </Button>
        <Button size="sm" onClick={() => setOpen(true)}>
          Edit selected
        </Button>
      </div>
      {open && (
        <ResponsiveDialog
          open
          onOpenChange={setOpen}
          title={`Edit ${pluralize(rows.length, "country")}`}
          description="Only what you set here changes. Everything else stays as it is."
          footer={
            <Button onClick={() => setConfirming(true)} disabled={!changes.length}>
              Review change
            </Button>
          }
        >
          <div className="grid gap-3 pb-2 sm:grid-cols-2">
            <Field label="Requirement" htmlFor="bulk-type">
              <Combobox id="bulk-type" value={type} onChange={setType} options={[{ value: KEEP, label: "Keep as is" }, ...REQUIREMENT_TYPES.map((t) => ({ value: t, label: REQUIREMENT_META[t].label }))]} placeholder="Keep as is" searchPlaceholder="Search" emptyText="No match" />
            </Field>
            <Field label="Allowed stay (days)" htmlFor="bulk-stay">
              <Input id="bulk-stay" type="number" min={1} inputMode="numeric" placeholder="Keep as is" value={stay} onChange={(e) => setStay(e.target.value)} />
            </Field>
            <Field label="Status" htmlFor="bulk-status">
              <Combobox id="bulk-status" value={status} onChange={setStatus} options={[{ value: KEEP, label: "Keep as is" }, ...ENTRY_STATUSES.map((s) => ({ value: s, label: ENTRY_STATUS_META[s].label }))]} placeholder="Keep as is" searchPlaceholder="Search" emptyText="No match" />
            </Field>
            <Field label="Official source" htmlFor="bulk-url">
              <Input id="bulk-url" type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
            </Field>
            <label className="flex min-h-11 items-center gap-2.5 text-sm sm:col-span-2">
              <Checkbox checked={verify} onCheckedChange={(v) => setVerify(v === true)} />
              <CalendarCheck className="size-4 text-accent" /> Mark as verified today
            </label>
          </div>
        </ResponsiveDialog>
      )}
      {confirming && (
        <ResponsiveDialog
          open
          onOpenChange={setConfirming}
          title={`Change ${pluralize(rows.length, "country")}?`}
          description={changes.join(" · ")}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <SubmitButton pending={pending} onClick={apply}>
                Apply to {pluralize(rows.length, "country")}
              </SubmitButton>
            </>
          }
        >
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto pb-2 text-sm" aria-label="Affected countries">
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
