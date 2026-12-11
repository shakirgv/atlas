"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import { Segmented } from "@/components/ui/misc";
import { ShareDialog } from "@/components/share/share-dialog";

/**
 * "Share…" from the Memories page: the memories now shown (the filters make the selection), or every
 * memory of the picked trip, including ones written later. Private memories are never in either.
 */
export function ShareMemoriesDialog({ memoryIds, privateCount, trip, enabled, onOpenChange }: { memoryIds: string[]; privateCount: number; trip: { id: string; title: string } | null; enabled: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const [scope, setScope] = useState<"shown" | "trip">(trip ? "trip" : "shown");
  const whole = scope === "trip" && trip;
  const header = (
    <div className="flex flex-col gap-1.5">
      {trip && (
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: "trip", label: t("memories.shareMany.allOfTrip", { trip: trip.title }) },
            { value: "shown", label: t("memories.shareMany.these", { count: memoryIds.length }) },
          ]}
        />
      )}
      <p className="text-xs text-muted">
        {whole ? t("memories.shareMany.wholeTripHint") : t("memories.shareMemoriesDialog.asFilteredPage", { memories: tr("units.memories", { count: memoryIds.length }) })}
        {privateCount ? ` ${tr("units.privateMemories", { count: privateCount })} left out.` : ""}
      </p>
    </div>
  );
  return (
    <ShareDialog
      key={scope}
      kind="memories"
      targetId={whole ? trip.id : null}
      memoryIds={whole ? undefined : memoryIds}
      title={whole ? t("memories.shareMany.title", { trip: trip.title }) : tr("units.memories", { count: memoryIds.length })}
      enabled={enabled && (Boolean(whole) || memoryIds.length > 0)}
      onOpenChange={onOpenChange}
      header={header}
    />
  );
}
