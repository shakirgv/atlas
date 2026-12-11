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
import { DangerRow, Segmented, SettingRow, SettingsSection, StatusChip } from "./ui";
import { usePrefs } from "./use-prefs";
import { RECAP_FEATURED_MAX, RECAP_FEATURED_MIN, RECAP_SPEEDS, type Prefs } from "@/lib/prefs";
import type { RecapYear } from "@/lib/recap";
import { Switch } from "@/components/ui/misc";
import { NativeSelect } from "@/components/ui/input";

/** Settings → Year recap: the years with a story (same rules as the recap) and what a story includes. */
export function RecapSection({ years, initial }: { years: RecapYear[]; initial: Prefs }) {
  const { prefs, save } = usePrefs(initial);
  const r = prefs.recap;
  const set = <K extends keyof Prefs["recap"]>(key: K, value: Prefs["recap"][K]) => void save({ recap: { [key]: value } }, { recap: { [key]: r[key] } });
  return (
    <SettingsSection id="recap" icon={Sparkles} title="Year recap" description="Your travels as a story you can flip through, download and share. A year appears once a trip day is completed in it, or while you plan trips in it. Photo dates, covers, dream trips and sample trips never make a year.">
      <SettingRow label="Years" hint={years.length ? "Travelled: a completed trip day in that year. Planning: trips planned, nothing travelled yet." : "No year has a recap yet: complete a trip day or plan a trip."} full={years.length > 0}>
        {years.length > 0 && (
          <ul className="flex flex-wrap gap-2" data-testid="recap-years">
            {years.map((y) => (
              <li key={y.year}>
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`/recap/${y.year}`}>
                    <span className="num">{y.year}</span>
                    <StatusChip tone={y.kind === "travelled" ? "ok" : "muted"}>{y.kind === "travelled" ? "Travelled" : "Planning"}</StatusChip>
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SettingRow>
      <SettingRow label="Include money" hint="Adds a spending slide. Off by default; a share link shows money only if this is on and you confirm it when creating the link.">
        <Switch checked={r.includeMoney} onCheckedChange={(v) => set("includeMoney", v)} aria-label="Include money" />
      </SettingRow>
      <SettingRow label="Dream trips as a “Someday” slide" hint="One slide with your dream trips' map, in a planning year. Dream trips never count anywhere else.">
        <Switch checked={r.includeDreams} onCheckedChange={(v) => set("includeDreams", v)} aria-label="Include dream trips slide" />
      </SettingRow>
      <SettingRow label="Flights slide" hint="Your flights, distance and hours in the air from the flight log (Bookings → Flights), in a year with logged flights.">
        <Switch checked={r.includeFlights} onCheckedChange={(v) => set("includeFlights", v)} aria-label="Include flights slide" />
      </SettingRow>
      <SettingRow label="Food slide" hint="Dishes you tried and the cuisines they came from (Food log), in a year with tried dishes. Only your own dish photos are used.">
        <Switch checked={r.includeFood} onCheckedChange={(v) => set("includeFood", v)} aria-label="Include food slide" />
      </SettingRow>
      <SettingRow label="Featured photos" htmlFor="s-recap-photos" hint="How many of your best photos make the cover collage.">
        <NativeSelect id="s-recap-photos" value={String(r.featuredPhotos)} onChange={(e) => set("featuredPhotos", Number(e.target.value))} className="w-24">
          {Array.from({ length: RECAP_FEATURED_MAX - RECAP_FEATURED_MIN + 1 }, (_, i) => RECAP_FEATURED_MIN + i).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </NativeSelect>
      </SettingRow>
      <SettingRow label="Autoplay speed" hint="How long each slide stays before the next one.">
        <Segmented
          label="Autoplay speed"
          value={r.speed}
          onChange={(v) => set("speed", v)}
          options={RECAP_SPEEDS.map((v) => ({ value: v, label: v === "slow" ? "Slow" : v === "fast" ? "Fast" : "Normal" }))}
        />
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
