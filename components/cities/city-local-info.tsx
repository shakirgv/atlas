"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Bus, ExternalLink, Link2, Map as MapIcon, Pencil, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveCityInfo } from "@/actions/cities";
import { noteSuggestions, type CityInfo, type CityInfoPatch, type CityLinkField, type CityTextField, type Neighbourhood } from "@/lib/city-info";
import { contactProblem, safeUrl, type Merged } from "@/lib/country-info";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditableValue, EditedDot, Row, SectionCard } from "@/components/countries/essentials-tab";

const own = (v: string | undefined): Merged<string> => ({ value: v ?? null, edited: Boolean(v) });

/** A line of my own notes that touches the topic, offered once as a start for an empty field. */
function FromNotes({ lines, onUse }: { lines: string[]; onUse: (line: string) => void }) {
  const t = useTranslations();
  if (!lines.length) return null;
  return (
    <ul className="mt-1 flex flex-col gap-1" aria-label={t("cities.localInfo.fromNotes")}>
      {lines.map((l) => (
        <li key={l} className="flex items-start gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs text-muted">
          <span className="min-w-0 flex-1 break-words">{t("cities.localInfo.fromNotesLine", { line: l })}</span>
          <button type="button" onClick={() => onUse(l)} className="shrink-0 font-medium text-accent">
            {t("cities.localInfo.use")}
          </button>
        </li>
      ))}
    </ul>
  );
}

function NeighbourhoodRow({ item, onSave, onRemove }: { item: Neighbourhood; onSave: (n: Neighbourhood) => void; onRemove: () => void }) {
  const t = useTranslations();
  const [draft, setDraft] = useState<Neighbourhood | null>(null);
  if (draft) {
    const commit = () => {
      if (draft.name.trim()) onSave({ name: draft.name.trim(), note: draft.note.trim() });
      setDraft(null);
    };
    return (
      <form
        className="flex flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        <Input autoFocus aria-label={t("cities.localInfo.neighbourhoodName")} placeholder={t("cities.localInfo.neighbourhoodNamePlaceholder")} value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <Input aria-label={t("cities.localInfo.neighbourhoodNote")} placeholder={t("cities.localInfo.neighbourhoodNotePlaceholder")} value={draft.note} maxLength={240} onChange={(e) => setDraft({ ...draft, note: e.target.value })} onBlur={commit} />
      </form>
    );
  }
  return (
    <div className="flex items-start gap-1.5">
      <span className="min-w-0 flex-1 text-sm">
        <span className="font-medium">{item.name}</span>
        {item.note && <span className="text-muted"> · {item.note}</span>}
      </span>
      <button type="button" onClick={() => setDraft(item)} className="-my-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={t("cities.editDialog.title", { city: item.name })}>
        <Pencil className="size-3.5" />
      </button>
      <button type="button" onClick={onRemove} className="-my-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={t("cities.legs.removeNote", { name: item.name })}>
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

/**
 * Four editable cards for a city: Getting around, Neighbourhoods, Safety & etiquette and Useful links. They
 * start empty and only ever hold what was typed, with the same inline editing and "edited" dot as a country's
 * Essentials. A line of the city's own notes that fits an empty field is offered, never added by itself.
 */
export function CityLocalInfo({ cityId, cityName, info, notes }: { cityId: string; cityName: string; info: CityInfo; notes: string | null }) {
  const t = useTranslations();
  const [own_, setOwn] = useState<CityInfo>(info);
  const [pending, start] = useTransition();

  const save = (patch: CityInfoPatch) => {
    const before = own_;
    const next: CityInfo = { ...own_ };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || (Array.isArray(v) && !v.length)) delete (next as Record<string, unknown>)[k];
      else (next as Record<string, unknown>)[k] = v;
    }
    setOwn(next);
    start(async () => {
      const res = await saveCityInfo(cityId, patch);
      if (!res.ok) {
        toast.error(res.error);
        setOwn(before);
      }
    });
  };
  const text = (field: CityTextField, label: string, placeholder: string, multiline = false) => (
    <Row label={label}>
      <EditableValue label={label} merged={own(own_[field])} saving={pending} multiline={multiline} placeholder={placeholder} onSave={(v) => save({ [field]: v.trim() || null })} />
      {!own_[field] && <FromNotes lines={noteSuggestions(notes, field, 1)} onUse={(l) => save({ [field]: l })} />}
    </Row>
  );
  const link = (field: CityLinkField, label: string, placeholder: string) => (
    <Row label={label}>
      <EditableValue
        label={label}
        merged={own(own_[field])}
        saving={pending}
        placeholder={placeholder}
        validate={(v) => contactProblem("url", v)}
        onSave={(v) => save({ [field]: v.trim() || null })}
        render={(v) => {
          const href = safeUrl(v);
          return href ? (
            <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all font-medium text-accent">
              {t("cities.localInfo.openLink")} <ExternalLink className="size-3.5 shrink-0" />
            </a>
          ) : (
            v
          );
        }}
      />
    </Row>
  );
  const hoods = own_.neighbourhoods ?? [];
  const [adding, setAdding] = useState(false);
  const [fresh, setFresh] = useState<Neighbourhood>({ name: "", note: "" });
  const addHood = () => {
    if (fresh.name.trim()) save({ neighbourhoods: [...hoods, { name: fresh.name.trim(), note: fresh.note.trim() }] });
    setFresh({ name: "", note: "" });
    setAdding(false);
  };

  return (
    <div className="flex flex-col gap-6" data-testid="city-local-info">
      <SectionCard icon={Bus} title={t("cities.localInfo.gettingAround")}>
        {text("transit", t("cities.localInfo.publicTransport"), t("cities.localInfo.publicTransportPlaceholder", { city: cityName }), true)}
        {text("payment", t("cities.localInfo.card"), t("cities.localInfo.cardPlaceholder"))}
        {text("taxi", t("cities.localInfo.taxi"), t("cities.localInfo.taxiPlaceholder"))}
        {text("walking", t("cities.localInfo.walking"), t("cities.localInfo.walkingPlaceholder"), true)}
      </SectionCard>

      <SectionCard icon={MapIcon} title={t("cities.localInfo.neighbourhoods")}>
        {hoods.length === 0 && !adding && <p className="text-sm text-muted">{t("cities.localInfo.neighbourhoodsEmpty")}</p>}
        <div className="flex flex-col gap-2.5">
          {hoods.map((h, i) => (
            <NeighbourhoodRow key={`${h.name}-${i}`} item={h} onSave={(n) => save({ neighbourhoods: hoods.map((x, j) => (j === i ? n : x)) })} onRemove={() => save({ neighbourhoods: hoods.filter((_, j) => j !== i) })} />
          ))}
        </div>
        {adding ? (
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              addHood();
            }}
          >
            <Input autoFocus aria-label={t("cities.localInfo.neighbourhoodName")} placeholder={t("cities.localInfo.neighbourhoodNamePlaceholder")} value={fresh.name} maxLength={80} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} />
            <Input aria-label={t("cities.localInfo.neighbourhoodNote")} placeholder={t("cities.localInfo.neighbourhoodNotePlaceholder")} value={fresh.note} maxLength={240} onChange={(e) => setFresh({ ...fresh, note: e.target.value })} onBlur={addHood} />
          </form>
        ) : (
          <Button size="sm" variant="secondary" className="self-start" onClick={() => setAdding(true)}>
            <Plus /> {t("cities.localInfo.addNeighbourhood")}
          </Button>
        )}
        {hoods.length > 0 && <EditedDot edited />}
      </SectionCard>

      <SectionCard icon={ShieldAlert} title={t("cities.localInfo.safety")}>
        {text("safety", t("cities.localInfo.safetyNotes"), t("cities.localInfo.safetyPlaceholder"), true)}
      </SectionCard>

      <SectionCard icon={Link2} title={t("cities.localInfo.links")}>
        {link("tourism_url", t("cities.localInfo.tourismSite"), "https://")}
        {link("transit_map_url", t("cities.localInfo.transitMap"), "https://")}
      </SectionCard>
    </div>
  );
}
