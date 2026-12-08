"use client";
import { useMemo, useState } from "react";
import { Award, Flag } from "lucide-react";
import type { BadgeState } from "@/lib/badges";
import { SEVEN_CONTINENTS, type Continent } from "@/lib/continents";
import { countryFlag, countryName } from "@/lib/countries";
import { fmtDate } from "@/lib/dates";
import type { FlagEntry } from "@/lib/stats";
import { cn, pluralize } from "@/lib/utils";
import { NativeSelect } from "@/components/ui/input";
import { Progress, Segmented } from "@/components/ui/misc";

export function BadgesGrid({ badges, yearLabel }: { badges: BadgeState[]; yearLabel: string }) {
  const earned = badges.filter((b) => b.earned).length;
  return (
    <section className="card p-5" aria-label="Achievements">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Award className="size-5 text-accent" /> Achievements
        </h2>
        <p className="text-sm text-muted">
          {earned} of {badges.length} earned{yearLabel === "All time" ? "" : ` by the end of ${yearLabel}`}
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {badges.map(({ def, earned: on, value, target }) => (
          <li key={def.id} className={cn("flex flex-col items-center gap-2 rounded-xl border border-border p-3 text-center", on ? "bg-accent-soft/40" : "bg-surface-2")} title={def.description}>
            <span className={cn("grid size-11 place-items-center rounded-full", on ? "bg-accent text-white" : "bg-border text-muted")}>
              <def.icon className="size-5" />
            </span>
            <span className={cn("text-sm font-medium leading-tight", !on && "text-muted")}>{def.title}</span>
            {on ? (
              <span className="text-xs text-muted">{fmtDate(on)}</span>
            ) : (
              <span className="flex w-full flex-col gap-1">
                <Progress value={(value / target) * 100} color="var(--muted)" />
                <span className="num text-[11px] text-muted">{target > 1 ? `${value.toLocaleString("en-US")} / ${target.toLocaleString("en-US")}` : "Locked"}</span>
              </span>
            )}
            <span className="sr-only">{def.description}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type FlagFilter = "all" | "visited" | "planned";

export function FlagCollection({ flags }: { flags: FlagEntry[] }) {
  const [status, setStatus] = useState<FlagFilter>("all");
  const [continent, setContinent] = useState<Continent | "all">("all");
  const shown = useMemo(() => flags.filter((f) => (continent === "all" || f.continent === continent) && (status === "all" || f.status === status)), [flags, status, continent]);
  const visited = flags.filter((f) => f.status === "visited").length;
  return (
    <section className="card p-5" aria-label="Flag collection">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Flag className="size-5 text-accent" /> Flag collection
          <span className="num text-sm font-normal text-muted">{visited} / 195</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect aria-label="Continent" value={continent} onChange={(e) => setContinent(e.target.value as Continent | "all")} className="w-44">
            <option value="all">All continents</option>
            {SEVEN_CONTINENTS.filter((c) => c !== "Antarctica").map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
          <Segmented
            size="sm"
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: "All" },
              { value: "visited", label: "Visited" },
              { value: "planned", label: "Planned" },
            ]}
          />
        </div>
      </div>
      {shown.length ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5">
          {shown.map((f) => {
            const label = `${countryName(f.code)}${f.status === "visited" ? ` · ${pluralize(f.visits, "visit")}` : f.status === "planned" ? " · planned" : ""}`;
            return (
              <li
                key={f.code}
                title={label}
                aria-label={label}
                className={cn(
                  "grid aspect-square place-items-center rounded-lg text-[26px] leading-none transition",
                  f.status === "visited" && "bg-visited-soft",
                  f.status === "planned" && "opacity-70 outline outline-2 -outline-offset-2 outline-planned",
                  f.status === "none" && "opacity-35 grayscale",
                )}
              >
                {countryFlag(f.code)}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">No flags match.</p>
      )}
    </section>
  );
}
