"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Car, Loader2, Maximize2, Pencil, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { saveLocalAddress, translateAddress } from "@/actions/safety";
import type { EmergencyPhrase } from "@/lib/language/emergency";
import type { TaxiTarget } from "@/lib/sos";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { BigAction, FullScreenCard, SosHint, SosSection } from "./sos-ui";

type Draft = { local: string; translit: string; fromAi: boolean };

/**
 * "Show to driver": the destination in the local script, large, its transliteration and a short local line.
 * A local address can be typed, or suggested by AI and saved only after I check it.
 */
export function TaxiCard({ targets, lang, langName, phrase, ai, online, onSaved }: { targets: TaxiTarget[]; lang: string | null; langName: string | null; phrase: EmergencyPhrase | null; ai: boolean; online: boolean; onSaved: (id: string, local: string | null, translit: string | null) => void }) {
  const tx = useTranslations();
  const [pick, setPick] = useState<string>(targets[0]?.id ?? "");
  const [show, setShow] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, start] = useTransition();
  const target = targets.find((t) => t.id === pick) ?? targets[0] ?? null;
  const editable = target && target.kind !== "departure";
  const [kind, id] = (target?.id ?? ":").split(":") as ["stay" | "place" | "dep", string];

  const translate = () =>
    start(async () => {
      if (!target || !lang || kind === "dep") return;
      const res = await translateAddress({ kind, id, language: lang });
      if (!res.ok) return void toast.error(res.error);
      setDraft({ local: res.data.local, translit: res.data.translit ?? "", fromAi: true });
    });

  const save = () =>
    start(async () => {
      if (!target || !draft || kind === "dep") return;
      const res = await saveLocalAddress({ kind, id, local: draft.local, translit: draft.translit || null });
      if (!res.ok) return void toast.error(res.error);
      onSaved(target.id, draft.local.trim() || null, draft.translit.trim() || null);
      setDraft(null);
      toast.success(tx("sos.taxi.saved"));
    });

  return (
    <SosSection id="sos-taxi" icon={Car} title={tx("sos.taxi.title")}>
      {!target ? (
        <SosHint>{tx("sos.taxi.none")}</SosHint>
      ) : (
        <>
          {targets.length > 1 && (
            <NativeSelect aria-label={tx("sos.taxi.destination")} value={target.id} onChange={(e) => setPick(e.target.value)} triggerClassName="min-h-12 text-base">
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.kind === "stay" ? tx("sos.taxi.hotel", { name: t.label }) : t.kind === "departure" ? tx("sos.taxi.departure", { name: t.label }) : t.label}
                </option>
              ))}
            </NativeSelect>
          )}
          <div className="flex flex-col gap-1">
            {target.localAddress ? (
              <>
                <p lang={lang ?? undefined} className="text-xl font-semibold select-text">
                  {target.localAddress}
                </p>
                {target.translit && <p className="text-sm text-muted">{target.translit}</p>}
              </>
            ) : (
              <p className="text-lg font-semibold">{target.label}</p>
            )}
            {target.address && <p className="text-sm text-muted select-text">{target.address}</p>}
          </div>
          <BigAction icon={Maximize2} onClick={() => setShow(true)} className="border-transparent bg-ink text-bg hover:bg-ink/90">
            {tx("sos.taxi.showToDriver")}
          </BigAction>

          {editable && !draft && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDraft({ local: target.localAddress ?? "", translit: target.translit ?? "", fromAi: false })}>
                <Pencil /> {target.localAddress ? tx("sos.taxi.editLocal") : tx("sos.taxi.addLocal")}
              </Button>
              {ai && online && lang && target.address && (
                <Button variant="secondary" size="sm" onClick={translate} disabled={pending}>
                  {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} {tx("sos.taxi.translateAi")}
                </Button>
              )}
            </div>
          )}
          {editable && !target.localAddress && !draft && <SosHint>{langName ? tx("sos.taxi.addInLanguage", { language: langName }) : tx("sos.taxi.addInLocal")}</SosHint>}

          {draft && (
            <form
              className="flex flex-col gap-3 rounded-xl border border-border p-3"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              {draft.fromAi && <p className="text-sm font-medium text-planned">{tx("sos.taxi.aiCheck")}</p>}
              <Field label={tx("places.dialog.localAddress")} htmlFor="taxi-local">
                <Textarea id="taxi-local" lang={lang ?? undefined} value={draft.local} onChange={(e) => setDraft({ ...draft, local: e.target.value })} className="min-h-20 text-base" />
              </Field>
              <Field label={tx("places.dialog.transliteration")} htmlFor="taxi-translit">
                <Input id="taxi-translit" value={draft.translit} onChange={(e) => setDraft({ ...draft, translit: e.target.value })} />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" disabled={pending || !online}>
                  {pending && <Loader2 className="animate-spin" />} {tx("common.save")}
                </Button>
                <Button variant="ghost" onClick={() => setDraft(null)}>
                  {tx("common.cancel")}
                </Button>
              </div>
              {!online && <SosHint>{tx("sos.taxi.needsConnection")}</SosHint>}
            </form>
          )}

          <FullScreenCard open={show} onClose={() => setShow(false)} title={tx("sos.taxi.showToDriver")}>
            {phrase && (
              <div className="flex flex-col gap-1">
                <p lang={lang ?? undefined} className="text-2xl font-medium sm:text-3xl">
                  {phrase.local}
                </p>
                <p className="text-sm text-muted">{phrase.english}</p>
              </div>
            )}
            <p lang={target.localAddress ? (lang ?? undefined) : "en"} className="font-display text-[clamp(32px,7vw,72px)] font-semibold leading-tight break-words select-text">
              {target.localAddress ?? [target.label, target.address].filter(Boolean).join(", ")}
            </p>
            {target.localAddress && target.translit && <p className="text-xl text-muted">{target.translit}</p>}
            {target.localAddress && <p className="text-base text-muted">{[target.label, target.address].filter(Boolean).join(", ")}</p>}
          </FullScreenCard>
        </>
      )}
    </SosSection>
  );
}
