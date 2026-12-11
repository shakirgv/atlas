"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Link2, Loader2, MapPin, MapPinOff, Pencil, Plus, Search, Sparkles, Undo2, X } from "lucide-react";
import { addConfidentSuggestions, addManualSuggestion, addSuggestionAsPlace, editSuggestion, linkSuggestion, setSuggestionStatus } from "@/actions/inspiration";
import { CONFIDENT } from "@/lib/inspiration/model";
import type { CityOption, PlaceOption, SuggestionView } from "@/lib/inspiration/view";
import { PLACE_CATEGORY_META } from "@/lib/icons";
import { PLACE_CATEGORIES, type PlaceCategory } from "@/lib/types";
import { useGeocode } from "@/hooks/use-geocode";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const STATUS_TEXT: Record<SuggestionView["status"], string> = { get pending() { return tr("inspiration.suggestionStatus.pending"); }, get added() { return tr("inspiration.suggestionStatus.added"); }, get linked() { return tr("inspiration.suggestionStatus.linked"); }, get dismissed() { return tr("inspiration.suggestionStatus.dismissed"); } };

/** A small chip per suggestion, for the card. */
export function SuggestionChips({ list }: { list: SuggestionView[] }) {
  const shown = list.filter((s) => s.status !== "dismissed").slice(0, 4);
  if (!shown.length) return null;
  const more = list.filter((s) => s.status !== "dismissed").length - shown.length;
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((s) => (
        <span
          key={s.id}
          className={cn(
            "inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[11px] font-medium",
            s.status === "pending" ? "bg-accent-soft text-ink" : "bg-visited-soft text-visited",
          )}
          title={`${s.name} · ${STATUS_TEXT[s.status]}`}
        >
          {s.status === "pending" ? <MapPin className="size-3 shrink-0" /> : <Check className="size-3 shrink-0" />}
          <span className="truncate">{s.name}</span>
        </span>
      ))}
      {more > 0 ? <span className="px-1 text-[11px] text-muted">+{more}</span> : null}
    </div>
  );
}

function CityPicker({ cities, value, onPick, label }: { cities: CityOption[]; value: string | null; onPick: (id: string) => void; label: string }) {
  return (
    <NativeSelect aria-label={label} value={value ?? ""} onChange={(e) => e.target.value && onPick(e.target.value)} className="h-8 text-[13px]">
      <option value="">{label}</option>
      {cities.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name} · {c.tripTitle}
        </option>
      ))}
    </NativeSelect>
  );
}

function SuggestionRow({ s, cities, places, sourceTitle }: { s: SuggestionView; cities: CityOption[]; places: PlaceOption[]; sourceTitle: string | null }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(s.name);
  const [category, setCategory] = useState<PlaceCategory>(s.category);
  const [cityId, setCityId] = useState<string | null>(s.cityId);
  const [linkQuery, setLinkQuery] = useState("");
  const Icon = PLACE_CATEGORY_META[s.category].icon;
  const match = s.matchPlaceId ? places.find((p) => p.id === s.matchPlaceId) : null;
  const linked = s.placeId ? places.find((p) => p.id === s.placeId) : null;
  const city = cities.find((c) => c.id === s.cityId);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? t("common.failed"));
      toast.success(done);
      router.refresh();
    });
  const add = (city?: string) => run(() => addSuggestionAsPlace(s.id, city ? { cityId: city } : undefined), tr("inspiration.addedAsWant", { name: s.name }));
  const candidates = places.filter((p) => !linkQuery.trim() || p.name.toLowerCase().includes(linkQuery.trim().toLowerCase())).slice(0, 8);

  if (editing) {
    return (
      <li className="flex flex-col gap-2 rounded-[12px] border border-border bg-surface p-3">
        <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t("inspiration.placeName")} />
        <div className="grid gap-2 sm:grid-cols-2">
          <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as PlaceCategory)} aria-label={t("inspiration.category")}>
            {PLACE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {PLACE_CATEGORY_META[c].label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={cityId ?? ""} onChange={(e) => setCityId(e.target.value || null)} aria-label={t("inspiration.tripCity")}>
            <option value="">{t("inspiration.notInTrip")}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.tripTitle}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            disabled={pending || !name.trim()}
            onClick={() =>
              start(async () => {
                const res = await editSuggestion(s.id, { name, category, cityId });
                if (!res.ok) return void toast.error(res.error);
                setEditing(false);
                router.refresh();
              })
            }
          >
            {t("common.save")}
          </Button>
        </div>
      </li>
    );
  }

  return (
    <li className={cn("flex flex-col gap-2 rounded-[12px] border border-border bg-surface p-3", s.status === "dismissed" && "opacity-60")}>
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full" style={{ background: `${PLACE_CATEGORY_META[s.category].color}22`, color: PLACE_CATEGORY_META[s.category].color }}>
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-medium">{s.name}</span>
            <span className="text-[12px] text-muted">
              {PLACE_CATEGORY_META[s.category].label}
              {s.cityName ? ` · ${s.cityName}` : ""}
              {s.confidence !== null ? ` · ${tr("inspiration.confidence", { percent: Math.round(s.confidence * 100) })}` : ` · ${tr("inspiration.addedByHand")}`}
            </span>
          </div>
          {s.why ? <p className="text-[13px] text-ink/80">{s.why}</p> : null}
          {s.quote ? (
            <p className="mt-0.5 text-[12px] italic text-muted">
              “{s.quote}”{sourceTitle ? ` · ${sourceTitle}` : ""}
            </p>
          ) : null}
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
            {s.needsLocation ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-planned-soft px-2 py-0.5 font-medium text-[#b57a14] dark:text-planned">
                <MapPinOff className="size-3" />
                {t("inspiration.needsLocation")}
              </span>
            ) : null}
            {s.status === "pending" && !s.cityId ? <span className="rounded-full bg-ink/5 px-2 py-0.5 font-medium text-muted">{t("inspiration.notInTrip")}</span> : null}
            {s.status === "pending" && city ? <span className="rounded-full bg-ink/5 px-2 py-0.5 font-medium text-muted">{city.tripTitle}</span> : null}
            {s.status === "pending" && match ? <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium">{t("inspiration.suggestionList.alreadyPlaces", { name: match.name })}</span> : null}
            {s.status === "added" || s.status === "linked" ? (
              <a href={`/places?open=${s.placeId}`} className="rounded-full bg-success/10 px-2 py-0.5 font-medium text-success hover:underline">
                {STATUS_TEXT[s.status]}
                {linked ? `: ${linked.name}` : ""}
              </a>
            ) : null}
          </div>
        </div>
      </div>
      {s.status === "pending" ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {match ? (
            <>
              <Button size="sm" onClick={() => run(() => linkSuggestion(s.id), tr("inspiration.linkedTo", { name: match.name }))} disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <Link2 />}
                {t("inspiration.linkToExisting")}
              </Button>
              {s.cityId ? (
                <Button size="sm" variant="ghost" onClick={() => add()} disabled={pending}>
                  {t("inspiration.addAsNew")}
                </Button>
              ) : null}
            </>
          ) : s.cityId ? (
            <Button size="sm" onClick={() => add()} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Plus />}
              {t("inspiration.addAsPlace")}
            </Button>
          ) : (
            <div className="w-56">
              <CityPicker cities={cities} value={null} onPick={(id) => add(id)} label={t("inspiration.addToTrip")} />
            </div>
          )}
          {!match ? (
            <Popover>
              <PopoverTrigger asChild>
                <Button size="sm" variant="secondary" disabled={pending}>
                  <Link2 />
                  {t("inspiration.linkToExisting")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-72 p-2" align="start">
                <Input value={linkQuery} onChange={(e) => setLinkQuery(e.target.value)} placeholder={t("inspiration.searchYourPlaces")} className="mb-2 h-9" autoFocus />
                <ul className="max-h-60 overflow-y-auto">
                  {candidates.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="w-full rounded-[8px] px-2 py-1.5 text-start text-sm hover:bg-ink/5" onClick={() => run(() => linkSuggestion(s.id, p.id), tr("inspiration.linkedTo", { name: p.name }))}>
                        {p.name}
                        {p.cityName ? <span className="text-muted"> · {p.cityName}</span> : null}
                      </button>
                    </li>
                  ))}
                  {!candidates.length ? <li className="px-2 py-1.5 text-sm text-muted">{t("inspiration.noPlacesMatch")}</li> : null}
                </ul>
              </PopoverContent>
            </Popover>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)} disabled={pending}>
            <Pencil />
            {t("inspiration.edit")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => run(() => setSuggestionStatus(s.id, "dismissed"), tr("inspiration.suggestionStatus.dismissed"))} disabled={pending}>
            <X />
            {t("inspiration.dismiss")}
          </Button>
        </div>
      ) : s.status === "dismissed" ? (
        <div>
          <Button size="sm" variant="ghost" onClick={() => run(() => setSuggestionStatus(s.id, "pending"), tr("inspiration.backInReview"))} disabled={pending}>
            <Undo2 />
            {t("inspiration.undoDismiss")}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** "Add a place by hand": a place search near the item's city, when AI is off or missed one. */
function ManualAdd({ itemId, cities, near }: { itemId: string; cities: CityOption[]; near: CityOption | null }) {
  const t = useTranslations();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [cityId, setCityId] = useState(near?.id ?? "");
  const [pending, start] = useTransition();
  const city = cities.find((c) => c.id === cityId) ?? null;
  const centre = city?.lat != null && city.lng != null ? { lat: city.lat, lng: city.lng } : null;
  const { results, loading } = useGeocode(q, { near: centre, country: city?.countryCode ?? null, poi: Boolean(centre) });
  const pick = (r: (typeof results)[number] | null) =>
    start(async () => {
      const res = await addManualSuggestion(itemId, {
        name: r?.name ?? q.trim(),
        category: "sight",
        cityId: city?.id ?? null,
        cityName: city?.name ?? r?.city ?? null,
        countryCode: city?.countryCode ?? r?.countryCode ?? null,
        lat: r?.lat ?? null,
        lng: r?.lng ?? null,
        address: r?.address ?? null,
      });
      if (!res.ok) return void toast.error(res.error);
      setQ("");
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-2 rounded-[12px] border border-dashed border-border p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_200px]">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("inspiration.manualSearch")} className="ps-9" aria-label={t("inspiration.manualSearchLabel")} />
        </div>
        <NativeSelect value={cityId} onChange={(e) => setCityId(e.target.value)} aria-label={t("inspiration.nearCity")}>
          <option value="">{t("inspiration.anywhere")}</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.tripTitle}
            </option>
          ))}
        </NativeSelect>
      </div>
      {q.trim().length >= 2 ? (
        <ul className="flex flex-col">
          {loading ? <li className="px-2 py-1.5 text-sm text-muted">{t("inspiration.searching")}</li> : null}
          {results.slice(0, 5).map((r) => (
            <li key={r.id}>
              <button type="button" disabled={pending} className="w-full rounded-[8px] px-2 py-1.5 text-start text-sm hover:bg-ink/5" onClick={() => pick(r)}>
                {r.name} <span className="text-muted">· {r.label}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" disabled={pending} className="w-full rounded-[8px] px-2 py-1.5 text-start text-sm text-muted hover:bg-ink/5" onClick={() => pick(null)}>
              {tr("inspiration.addWithoutLocation", { name: q.trim() })}
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  );
}

/** The review panel of one item: every suggestion with its actions, "Add all confident", and a place search. */
export function SuggestionList({ itemId, list, cities, places, sourceTitle, itemCityId }: { itemId: string; list: SuggestionView[]; cities: CityOption[]; places: PlaceOption[]; sourceTitle: string | null; itemCityId: string | null }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const confident = list.filter((s) => s.status === "pending" && (s.confidence ?? 0) >= CONFIDENT && (s.cityId || s.matchPlaceId));
  const order = { pending: 0, added: 1, linked: 1, dismissed: 2 } as const;
  const sorted = [...list].sort((a, b) => order[a.status] - order[b.status] || (b.confidence ?? 0) - (a.confidence ?? 0));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[15px] font-semibold">
          <Sparkles className="size-4 text-accent" />
          {t("inspiration.placesInIt")}
        </h3>
        {confident.length ? (
          <Button
            size="sm"
            variant="soft"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await addConfidentSuggestions(itemId);
                if (!res.ok) return void toast.error(res.error);
                const { added, linked, skipped } = res.data;
                toast.success([added ? `${added} added` : null, linked ? `${linked} linked` : null, skipped ? `${skipped} left to review` : null].filter(Boolean).join(" · ") || t("inspiration.nothingToAdd"));
                router.refresh();
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Check />}
            {tr("inspiration.addConfidentCount", { count: confident.length })}
          </Button>
        ) : null}
      </div>
      {sorted.length ? (
        <ul className="flex flex-col gap-2">
          {sorted.map((s) => (
            <SuggestionRow key={s.id} s={s} cities={cities} places={places} sourceTitle={sourceTitle} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("inspiration.noSuggestions")}</p>
      )}
      <ManualAdd itemId={itemId} cities={cities} near={cities.find((c) => c.id === itemCityId) ?? null} />
    </div>
  );
}
