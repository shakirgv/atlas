"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteTrip } from "@/actions/trips";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";

/** Deleting a trip takes everything in it, so the name has to be typed first. */
export function DeleteTripDialog({ trip, onOpenChange, onDeleted }: { trip: { id: string; title: string }; onOpenChange: (open: boolean) => void; onDeleted?: () => void }) {
  const t = useTranslations();
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const matches = typed.trim().toLowerCase() === trip.title.trim().toLowerCase();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!matches || pending) return;
    start(async () => {
      const res = await deleteTrip(trip.id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("trips.toast.deleted"));
      onOpenChange(false);
      onDeleted?.();
    });
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("trips.deleteDialog.title", { title: trip.title })}
      description={t("trips.deleteDialog.description")}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t("trips.deleteDialog.cancel")}
          </Button>
          <Button variant="danger" type="submit" form="delete-trip" disabled={!matches || pending}>
            {pending ? t("trips.deleteDialog.deleting") : t("trips.deleteDialog.confirm")}
          </Button>
        </>
      }
    >
      <form id="delete-trip" onSubmit={submit} className="pb-2">
        <Field label={t("trips.deleteDialog.confirmLabel", { title: trip.title })} htmlFor="delete-trip-name">
          <Input id="delete-trip-name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
        </Field>
      </form>
    </ResponsiveDialog>
  );
}
