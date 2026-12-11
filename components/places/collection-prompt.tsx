"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Landmark, X } from "lucide-react";
import { toast } from "sonner";
import { answerSuggestion, placeCollectionPrompt } from "@/actions/collections";
import type { BuiltinCollection } from "@/lib/collections";
import { Button } from "@/components/ui/button";

type Hit = { collection: BuiltinCollection; key: string; name: string };

/**
 * In the place drawer, for a Visited place at a UNESCO site or a wonder: "Did you visit <site>?" [Yes] [No].
 * Nothing is marked until I answer; No isn't asked again.
 */
export function CollectionPrompt({ place }: { place: { id: string; status: string; lat: number | null; lng: number | null } }) {
  const tx = useTranslations();
  const router = useRouter();
  const [hits, setHits] = useState<Hit[]>([]);
  const [pending, start] = useTransition();
  const eligible = place.status === "visited" && place.lat != null && place.lng != null;
  useEffect(() => {
    let live = true;
    if (!eligible) {
      const t = setTimeout(() => setHits([]), 0);
      return () => clearTimeout(t);
    }
    void placeCollectionPrompt(place.id).then((res) => {
      if (live && res.ok) setHits(res.data);
    });
    return () => {
      live = false;
    };
  }, [place.id, eligible, place.lat, place.lng]);
  const hit = hits[0];
  if (!eligible || !hit) return null;
  const answer = (yes: boolean) =>
    start(async () => {
      const res = await answerSuggestion(hit.collection, hit.key, yes, yes ? { kind: "place", id: place.id, date: null, tripId: null } : null);
      if (!res.ok) return void toast.error(res.error);
      setHits((h) => h.slice(1));
      if (yes) toast.success(tx("collections.review.markedVisited", { name: hit.name }), { action: { label: tx("stats.tabs.collections"), onClick: () => router.push("/stats?tab=collections") } });
    });
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-2 p-3" data-testid="collection-prompt">
      <Landmark className="size-4 shrink-0 text-accent" aria-hidden />
      <p className="min-w-0 flex-1 text-sm">
        {tr.rich("places.collectionPrompt.question", { name: hit.name, b: (c) => <span className="font-medium">{c}</span> })}{" "}
        <Link href="/stats?tab=collections" className="text-xs text-muted hover:text-accent">
          {hit.collection === "wonders" ? tx("collections.builtin.wonders.title") : tx("collections.builtin.unesco.title")}
        </Link>
      </p>
      <div className="flex gap-2">
        <Button size="sm" disabled={pending} onClick={() => answer(true)}>
          <Check /> {tx("places.visitPrompt.yes")}
        </Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => answer(false)}>
          <X /> {tx("places.visitPrompt.no")}
        </Button>
      </div>
    </div>
  );
}
