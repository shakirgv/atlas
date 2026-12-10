"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Database, Loader2, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteSampleData, loadSampleData } from "@/actions/sample";
import { sampleCounts } from "@/actions/data-admin";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { DangerRow, SettingRow, SettingsSection, StatusChip } from "./ui";

/** Settings → Year recap: links to the story for this year, last year and all time. */
export function RecapSection() {
  const year = new Date().getFullYear();
  return (
    <SettingsSection id="recap" icon={Sparkles} title="Year recap" description="Your travels as a story you can flip through and download. Sample trips are left out.">
      <SettingRow label="Open a recap">
        <Button size="sm" variant="secondary" asChild>
          <Link href={`/recap/${year}`}>This year</Link>
        </Button>
        <Button size="sm" variant="secondary" asChild>
          <Link href={`/recap/${year - 1}`}>Last year</Link>
        </Button>
        <Button size="sm" variant="secondary" asChild>
          <Link href="/recap/all">All time</Link>
        </Button>
      </SettingRow>
    </SettingsSection>
  );
}

type Counts = { trips: number; countries: number; cities: number; places: number; expenses: number; memories: number; documents: number };

/** Settings → Sample data: separate trips tagged Sample, left out of stats, recap, share links and enrichment. */
export function SampleSection({ hasSample, hasReal }: { hasSample: boolean; hasReal: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [asking, setAsking] = useState(false);

  const askDelete = async () => {
    setAsking(true);
    const r = await sampleCounts();
    if (!r.ok) {
      setAsking(false);
      return void toast.error(r.error);
    }
    setCounts(r.data);
  };

  const parts = counts
    ? (
        [
          [counts.trips, "trip", "trips"],
          [counts.countries, "country", "countries"],
          [counts.cities, "city", "cities"],
          [counts.places, "place", "places"],
          [counts.expenses, "expense", "expenses"],
          [counts.memories, "memory", "memories"],
          [counts.documents, "document", "documents"],
        ] as const
      )
        .filter(([n]) => n)
        .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
    : [];

  return (
    <SettingsSection id="sample" icon={Database} title="Sample data" description="A ready-made trip (Türkiye, Italy and Japan) to explore every screen. It's tagged Sample and kept out of stats, recap, share links and enrichment." status={hasSample ? <StatusChip tone="warn">Sample loaded</StatusChip> : null}>
      <SettingRow label="Load sample data" hint={hasReal ? "You already have your own trips. The sample is added next to them as a separate trip and doesn't change them." : "Adds one sample trip with places, bookings, expenses, memories and documents."}>
        <Button
          size="sm"
          disabled={hasSample || busy}
          onClick={() =>
            start(async () => {
              const res = await loadSampleData();
              if (!res.ok) return void toast.error(res.error);
              toast.success("Sample trip loaded", { description: "Covers are fetched in the background." });
              router.push(`/trips/${res.data.tripId}`);
              void fetch(`/api/cover/sample`, { method: "POST" })
                .then(() => router.refresh())
                .catch(() => {});
            })
          }
        >
          <Sparkles /> {hasSample ? "Sample data loaded" : "Load sample data"}
        </Button>
      </SettingRow>
      {hasSample ? (
        <DangerRow label="Delete sample data" hint="Removes everything tagged Sample. Your own data is untouched.">
          <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" disabled={busy || asking} onClick={() => void askDelete()}>
            {asking && !counts ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete sample data
          </Button>
        </DangerRow>
      ) : null}
      {counts ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && !busy && (setCounts(null), setAsking(false))}
          title="Delete sample data?"
          description="Only items tagged Sample are removed."
          footer={
            <>
              <Button variant="secondary" disabled={busy} onClick={() => (setCounts(null), setAsking(false))}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  start(async () => {
                    const res = await deleteSampleData();
                    setCounts(null);
                    setAsking(false);
                    if (!res.ok) return void toast.error(res.error);
                    toast.success("Sample data deleted");
                  })
                }
              >
                Delete sample data
              </Button>
            </>
          }
        >
          <p className="pb-2 text-sm">{parts.length ? `This deletes ${parts.join(", ")}.` : "There's nothing tagged Sample left."}</p>
        </ResponsiveDialog>
      ) : null}
    </SettingsSection>
  );
}
