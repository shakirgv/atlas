"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Copy, ImageDown, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { duplicateTrip, setTripArchived, setTripDream } from "@/actions/trips";
import { runEnrichmentNow } from "@/actions/enrichment";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DeleteTripDialog } from "./delete-trip-dialog";

export type MenuTrip = { id: string; title: string; dream: boolean; archived: boolean };

/**
 * The "⋯" menu of a trip, on its card and in its hero. `children` are extra items shown first.
 * `onDeleted` lets the trip's own page leave once the trip is gone.
 */
export function TripMenu({ trip, trigger, children, onDeleted }: { trip: MenuTrip; trigger: React.ReactNode; children?: React.ReactNode; onDeleted?: () => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [pending, start] = useTransition();

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      const res = await action();
      if (!res.ok) toast.error(res.error);
      else toast.success(done);
    });
  const duplicate = () =>
    start(async () => {
      const loading = toast.loading(t("trips.toast.copying", { title: trip.title }));
      const res = await duplicateTrip(trip.id);
      if (!res.ok) return void toast.error(res.error, { id: loading });
      const id = res.data?.id;
      toast.success(t("trips.toast.duplicated"), { id: loading, action: id ? { label: t("trips.toast.open"), onClick: () => router.push(`/trips/${id}`) } : undefined });
    });

  // One batch of locations and covers for this trip only, within the providers' daily limits.
  const enrich = () =>
    start(async () => {
      const loading = toast.loading(t("settings.enrichmentFields.enrichingTrip", { title: trip.title }));
      const res = await runEnrichmentNow(trip.id);
      if (!res.ok) return void toast.error(res.error, { id: loading });
      const r = res.data;
      const left = r.geocodeNotFound + r.coverNotFound;
      toast.success(r.geocoded + r.covers ? t("settings.enrichmentFields.enrichDone", { located: r.geocoded, covers: r.covers }) : t("settings.enrichmentFields.enrichNothing"), {
        id: loading,
        description: left ? t("settings.enrichmentFields.enrichNotFound", { count: left }) : undefined,
      });
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent>
          {children}
          {children ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem disabled={pending} onSelect={duplicate}>
            <Copy /> {t("trips.menu.duplicate")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={enrich}>
            <ImageDown /> {t("trips.menu.enrich")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={() => run(() => setTripDream(trip.id, !trip.dream), trip.dream ? tr("trips.toast.backToPlanning") : tr("trips.toast.markedDream"))}>
            <Sparkles /> {trip.dream ? t("trips.menu.unmarkDream") : t("trips.menu.markDream")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={() => run(() => setTripArchived(trip.id, !trip.archived), trip.archived ? tr("trips.toast.unarchived") : tr("trips.toast.archived"))}>
            {trip.archived ? <ArchiveRestore /> : <Archive />} {trip.archived ? t("trips.menu.unarchive") : t("trips.menu.archive")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => setDeleting(true)}>
            <Trash2 /> {t("trips.menu.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {deleting && <DeleteTripDialog trip={trip} onOpenChange={setDeleting} onDeleted={onDeleted} />}
    </>
  );
}
