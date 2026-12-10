"use client";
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
      const loading = toast.loading(`Copying “${trip.title}”…`);
      const res = await duplicateTrip(trip.id);
      if (!res.ok) return void toast.error(res.error, { id: loading });
      const id = res.data?.id;
      toast.success("Trip duplicated", { id: loading, action: id ? { label: "Open", onClick: () => router.push(`/trips/${id}`) } : undefined });
    });

  // One batch of locations and covers for this trip only, within the providers' daily limits.
  const enrich = () =>
    start(async () => {
      const loading = toast.loading(`Filling in locations and covers for “${trip.title}”…`);
      const res = await runEnrichmentNow(trip.id);
      if (!res.ok) return void toast.error(res.error, { id: loading });
      const r = res.data;
      const left = r.geocodeNotFound + r.coverNotFound;
      toast.success(r.geocoded + r.covers ? `${r.geocoded} located, ${r.covers} covers added` : "Nothing left to fill in", {
        id: loading,
        description: left ? `${left} not found: see Settings → Services → Background enrichment.` : undefined,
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
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={enrich}>
            <ImageDown /> Enrich this trip
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={() => run(() => setTripDream(trip.id, !trip.dream), trip.dream ? "Back to planning" : "Marked as a dream")}>
            <Sparkles /> {trip.dream ? "Unmark dream" : "Mark as dream"}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={() => run(() => setTripArchived(trip.id, !trip.archived), trip.archived ? "Back in your trips" : "Trip archived")}>
            {trip.archived ? <ArchiveRestore /> : <Archive />} {trip.archived ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => setDeleting(true)}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {deleting && <DeleteTripDialog trip={trip} onOpenChange={setDeleting} onDeleted={onDeleted} />}
    </>
  );
}
