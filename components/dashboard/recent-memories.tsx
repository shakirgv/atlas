"use client";
import Link from "next/link";
import { ArrowRight, Camera, PenLine, Plus } from "lucide-react";
import type { MemoryVM } from "@/lib/data";
import { EmptyState } from "@/components/common/empty-state";
import { MemoryMini } from "@/components/memories/memory-mini";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/shell/workspace";

/** The newest photos of one trip, offered as a first memory. */
export type PhotoStrip = { tripId: string; date: string; photos: { id: string; thumbUrl: string | null; caption: string | null }[] };

export function RecentMemories({ memories, strip }: { memories: MemoryVM[]; strip: PhotoStrip | null }) {
  const ws = useWorkspace();
  return (
    <section aria-label="Recent memories">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Camera className="size-5 text-accent" /> Recent memories
        </h2>
        <Link href="/memories" className="flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-accent hover:underline">
          See all <ArrowRight className="size-4" />
        </Link>
      </div>
      {memories.length ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {memories.map((m) => (
            <MemoryMini key={m.id} m={m} />
          ))}
        </div>
      ) : strip ? (
        <div className="card flex flex-col gap-4 p-4 sm:p-5">
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {strip.photos.map((p) => (
              <li key={p.id} className="relative aspect-square overflow-hidden rounded-xl bg-surface-2">
                {p.thumbUrl && <img src={p.thumbUrl} alt={p.caption ?? "Trip photo"} loading="lazy" className="absolute inset-0 size-full object-cover" />}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">Your latest photos aren&apos;t part of a memory yet.</p>
            <Button size="sm" onClick={() => ws.openQuickAdd({ kind: "memory", draft: { tripId: strip.tripId, date: strip.date, photoIds: strip.photos.map((p) => p.id) } })}>
              <PenLine /> Turn into a memory
            </Button>
          </div>
        </div>
      ) : (
        <EmptyState compact icon={Camera} title="No memories yet" description="Post a few lines and photos before, during and after the trip." action={<Button size="sm" onClick={() => ws.openQuickAdd("memory")}><Plus /> New memory</Button>} />
      )}
    </section>
  );
}
