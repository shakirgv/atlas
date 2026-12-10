"use client";
import { useState } from "react";
import { pluralize } from "@/lib/utils";
import { Segmented } from "@/components/ui/misc";
import { ShareDialog } from "@/components/share/share-dialog";

/**
 * "Share…" from the Memories page: the memories now shown (the filters make the selection), or every
 * memory of the picked trip, including ones written later. Private memories are never in either.
 */
export function ShareMemoriesDialog({ memoryIds, privateCount, trip, enabled, onOpenChange }: { memoryIds: string[]; privateCount: number; trip: { id: string; title: string } | null; enabled: boolean; onOpenChange: (o: boolean) => void }) {
  const [scope, setScope] = useState<"shown" | "trip">(trip ? "trip" : "shown");
  const whole = scope === "trip" && trip;
  const header = (
    <div className="flex flex-col gap-1.5">
      {trip && (
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: "trip", label: `All of ${trip.title}` },
            { value: "shown", label: `These ${memoryIds.length}` },
          ]}
        />
      )}
      <p className="text-xs text-muted">
        {whole ? "Every memory of this trip, including ones you write later." : `${pluralize(memoryIds.length, "memory", "memories")}, as filtered on the page.`}
        {privateCount ? ` ${pluralize(privateCount, "private memory", "private memories")} left out.` : ""}
      </p>
    </div>
  );
  return (
    <ShareDialog
      key={scope}
      kind="memories"
      targetId={whole ? trip.id : null}
      memoryIds={whole ? undefined : memoryIds}
      title={whole ? `${trip.title}: memories` : pluralize(memoryIds.length, "memory", "memories")}
      enabled={enabled && (Boolean(whole) || memoryIds.length > 0)}
      onOpenChange={onOpenChange}
      header={header}
    />
  );
}
