"use client";
import { useTranslations } from "next-intl";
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
  const t = useTranslations();
  const { prefs, save } = usePrefs(initial);
  const r = prefs.recap;
  const set = <K extends keyof Prefs["recap"]>(key: K, value: Prefs["recap"][K]) => void save({ recap: { [key]: value } }, { recap: { [key]: r[key] } });
  return (
    <SettingsSection id="recap" icon={Sparkles} title={t("settings.recapTitle")} description={t("settings.recapDescription")}>
      <SettingRow label={t("settings.recapFields.years")} hint={years.length ? t("settings.recapFields.yearsHint") : t("settings.recapFields.noYears")} full={years.length > 0}>
        {years.length > 0 && (
          <ul className="flex flex-wrap gap-2" data-testid="recap-years">
            {years.map((y) => (
              <li key={y.year}>
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`/recap/${y.year}`}>
                    <span className="num">{y.year}</span>
                    <StatusChip tone={y.kind === "travelled" ? "ok" : "muted"}>{y.kind === "travelled" ? t("recap.travelled") : t("trips.status.planning")}</StatusChip>
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SettingRow>
      <SettingRow label={t("settings.recapFields.includeMoney")} hint={t("settings.recapFields.includeMoneyHint")}>
        <Switch checked={r.includeMoney} onCheckedChange={(v) => set("includeMoney", v)} aria-label={t("settings.recapFields.includeMoney")} />
      </SettingRow>
      <SettingRow label={t("settings.recapFields.includeDreams")} hint={t("settings.recapFields.includeDreamsHint")}>
        <Switch checked={r.includeDreams} onCheckedChange={(v) => set("includeDreams", v)} aria-label={t("settings.dataSections.includeDreamTripsSlide")} />
      </SettingRow>
      <SettingRow label={t("settings.recapFields.includeFlights")} hint={t("settings.recapFields.includeFlightsHint")}>
        <Switch checked={r.includeFlights} onCheckedChange={(v) => set("includeFlights", v)} aria-label={t("settings.recapFields.includeFlightsLabel")} />
      </SettingRow>
      <SettingRow label={t("settings.recapFields.includeFood")} hint={t("settings.recapFields.includeFoodHint")}>
        <Switch checked={r.includeFood} onCheckedChange={(v) => set("includeFood", v)} aria-label={t("settings.recapFields.includeFoodLabel")} />
      </SettingRow>
      <SettingRow label={t("settings.recapFields.featuredPhotos")} htmlFor="s-recap-photos" hint={t("settings.recapFields.featuredPhotosHint")}>
        <NativeSelect id="s-recap-photos" value={String(r.featuredPhotos)} onChange={(e) => set("featuredPhotos", Number(e.target.value))} className="w-24">
          {Array.from({ length: RECAP_FEATURED_MAX - RECAP_FEATURED_MIN + 1 }, (_, i) => RECAP_FEATURED_MIN + i).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </NativeSelect>
      </SettingRow>
      <SettingRow label={t("settings.recapFields.speed")} hint={t("settings.recapFields.speedHint")}>
        <Segmented
          label={t("settings.recapFields.speed")}
          value={r.speed}
          onChange={(v) => set("speed", v)}
          options={RECAP_SPEEDS.map((v) => ({ value: v, label: v === "slow" ? t("settings.recapFields.speedSlow") : v === "fast" ? t("settings.recapFields.speedFast") : t("settings.recapFields.speedNormal") }))}
        />
      </SettingRow>
    </SettingsSection>
  );
}

type Counts = { trips: number; countries: number; cities: number; places: number; expenses: number; memories: number; documents: number };

/** Settings → Sample data: separate trips tagged Sample, left out of stats, recap, share links and enrichment. */
export function SampleSection({ hasSample, hasReal }: { hasSample: boolean; hasReal: boolean }) {
  const t = useTranslations();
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
    <SettingsSection id="sample" icon={Database} title={t("settings.sample.title")} description={t("settings.sample.description")} status={hasSample ? <StatusChip tone="warn">{t("settings.sampleFields.loadedChip")}</StatusChip> : null}>
      <SettingRow label={t("settings.sample.load")} hint={hasReal ? t("settings.sampleFields.loadHintReal") : t("settings.sampleFields.loadHint")}>
        <Button
          size="sm"
          disabled={hasSample || busy}
          onClick={() =>
            start(async () => {
              const res = await loadSampleData();
              if (!res.ok) return void toast.error(res.error);
              toast.success(t("settings.sample.tripLoaded"), { description: t("settings.sample.coversBackground") });
              router.push(`/trips/${res.data.tripId}`);
              void fetch(`/api/cover/sample`, { method: "POST" })
                .then(() => router.refresh())
                .catch(() => {});
            })
          }
        >
          <Sparkles /> {hasSample ? t("settings.sample.loaded") : t("settings.sample.load")}
        </Button>
      </SettingRow>
      {hasSample ? (
        <DangerRow label={t("settings.sample.delete")} hint={t("settings.sample.deleteBody")}>
          <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" disabled={busy || asking} onClick={() => void askDelete()}>
            {asking && !counts ? <Loader2 className="animate-spin" /> : <Trash2 />} {t("settings.sample.delete")}
          </Button>
        </DangerRow>
      ) : null}
      {counts ? (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && !busy && (setCounts(null), setAsking(false))}
          title={t("settings.sample.deleteTitle")}
          description={t("settings.sampleFields.onlySample")}
          footer={
            <>
              <Button variant="secondary" disabled={busy} onClick={() => (setCounts(null), setAsking(false))}>
                {t("common.cancel")}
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
                    toast.success(t("settings.sample.deleted"));
                  })
                }
              >
                {t("settings.sample.delete")}
              </Button>
            </>
          }
        >
          <p className="pb-2 text-sm">{parts.length ? t("settings.sampleFields.willDelete", { list: parts.join(", ") }) : t("settings.sampleFields.nothingLeft")}</p>
        </ResponsiveDialog>
      ) : null}
    </SettingsSection>
  );
}
