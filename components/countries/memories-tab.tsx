"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import Link from "next/link";
import { Camera, Images, LayoutGrid, MapPin, Plus, Rows3 } from "lucide-react";
import type { CityVM, MemoryVM } from "@/lib/data";
import { fmtDate } from "@/lib/dates";
import { gradientFor } from "@/lib/utils";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { EmptyState } from "@/components/common/empty-state";
import { SectionTitle } from "@/components/common/page-header";
import { useWorkspace } from "@/components/shell/workspace";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Checkbox, Segmented } from "@/components/ui/misc";
import { Emoji } from "@/components/common/emoji";

/** Plain text from Markdown-ish notes, for a two-line excerpt. */
const excerpt = (body: string | null) => (body ?? "").replace(/[#>*_`~[\]()!-]+/g, " ").replace(/\s+/g, " ").trim();

function MemoryCard({ m, city }: { m: MemoryVM; city: string | null }) {
  const t = useTranslations();
  const photo = m.photos[0];
  const text = excerpt(m.body);
  return (
    <Link href={`/memories?focus=${m.id}`} className="card card-hover group flex flex-col overflow-hidden">
      <div className="relative aspect-[16/9]" style={photo ? undefined : { background: gradientFor(m.id) }}>
        {photo?.thumb_url ? (
          <img src={photo.thumb_url} alt={photo.caption ?? m.title ?? ""} className="absolute inset-0 size-full object-cover" loading="lazy" />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-4xl">
            <Emoji emoji={m.mood ?? "📝"} />
          </span>
        )}
        <span className="absolute right-2.5 top-2.5 inline-flex h-6 items-center gap-1 rounded-full bg-black/45 px-2 text-[11px] font-medium text-white backdrop-blur">
          <Images className="size-3" /> {tr("units.photos", { count: m.photos.length })}
        </span>
      </div>
      <div className="flex flex-col gap-1 p-4">
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span>{fmtDate(m.date)}</span>
          {city && (
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="size-3" /> {city}
            </span>
          )}
        </p>
        <p className="line-clamp-1 font-display text-lg font-semibold">{m.title || t("countries.memoriesTab.untitled")}</p>
        {text && <p className="line-clamp-2 text-sm text-muted">{text}</p>}
      </div>
    </Link>
  );
}

const VIEWS = ["grid", "timeline"] as const;

/** Journal → Memories: cards or a timeline by date, filtered by city and by having photos. */
export function MemoriesTab({ countryId, memories, cities }: { countryId: string; memories: MemoryVM[]; cities: CityVM[] }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const [view, setView] = useStoredChoice("atlas-country-memories-view", VIEWS);
  const [cityId, setCityId] = useState("");
  const [withPhotos, setWithPhotos] = useState(false);
  const cityName = (id: string | null) => cities.find((c) => c.id === id)?.name ?? null;
  const shown = memories.filter((m) => (!cityId || m.city_id === cityId) && (!withPhotos || m.photos.length > 0)).sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map<string, MemoryVM[]>();
  for (const m of shown) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
  const add = <Button size="sm" onClick={() => ws.openQuickAdd({ kind: "memory", tripCountryId: countryId })}><Plus /> {t("common.newMemory")}</Button>;

  if (!memories.length) {
    return (
      <>
        <SectionTitle action={add}>{tr("units.memories", { count: 0 })}</SectionTitle>
        <EmptyState icon={Camera} title={t("countries.detail.noMemories")} description={t("countries.detail.noMemoriesHint")} />
      </>
    );
  }
  return (
    <>
      <SectionTitle action={add}>{tr("units.memories", { count: memories.length })}</SectionTitle>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          value={view}
          onChange={setView}
          options={[
            { value: "grid", label: t("countries.memoriesTab.grid"), icon: <LayoutGrid /> },
            { value: "timeline", label: t("countries.memoriesTab.timeline"), icon: <Rows3 /> },
          ]}
        />
        {cities.length > 1 && (
          <NativeSelect value={cityId} onChange={(e) => setCityId(e.target.value)} aria-label={t("countries.memoriesTab.filterCity")} className="w-auto">
            <option value="">{t("countries.budgetTab.allCities")}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        )}
        <label className="inline-flex min-h-9 items-center gap-2 text-sm">
          <Checkbox checked={withPhotos} onCheckedChange={(v) => setWithPhotos(v === true)} /> {t("countries.memoriesTab.hasPhotos")}
        </label>
      </div>
      {!shown.length ? (
        <EmptyState compact icon={Camera} title={t("countries.memoriesTab.noMatchTitle")} description={t("countries.memoriesTab.noMatchBody")} />
      ) : view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((m) => (
            <MemoryCard key={m.id} m={m} city={cityName(m.city_id)} />
          ))}
        </div>
      ) : (
        <ol className="flex flex-col gap-6 border-l-2 border-border pl-5">
          {[...byDate.entries()].map(([date, list]) => {
            const byCity = new Map<string, MemoryVM[]>();
            for (const m of list) {
              const name = cityName(m.city_id) ?? tr("countries.memoriesTab.elsewhere");
              byCity.set(name, [...(byCity.get(name) ?? []), m]);
            }
            return (
              <li key={date} className="relative">
                <span className="absolute -left-[27px] top-1.5 size-3 rounded-full bg-accent ring-4 ring-bg" aria-hidden />
                <h3 className="font-display text-lg font-semibold">{fmtDate(date)}</h3>
                {[...byCity.entries()].map(([name, ms]) => (
                  <div key={name} className="mt-2">
                    <p className="mb-2 inline-flex items-center gap-1 text-sm text-muted">
                      <MapPin className="size-3.5" /> {name}
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {ms.map((m) => (
                        <MemoryCard key={m.id} m={m} city={null} />
                      ))}
                    </div>
                  </div>
                ))}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
