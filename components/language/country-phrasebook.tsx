"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Languages, Loader2, Pencil, Plus, Sparkles, Trash2, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { addEssentialPhrases, createPhrase, deletePhrase, phrasesForCountry, setPhraseFlags, updatePhrase, type CountryPhrases } from "@/actions/language";
import type { Phrase, PhraseDraft } from "@/lib/language/types";
import { useSpeech } from "@/lib/language/speech";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { FullscreenPhrase, PhraseLine } from "./phrase-bits";
import { emptyDraft, PhraseDialog } from "./phrase-editor";

type Group = CountryPhrases["languages"][number];

/** The last phrasebook seen on this device, so the card still shows offline. */
const CACHE = (cca2: string) => `atlas-country-phrases-${cca2}`;

function readCache(cca2: string): CountryPhrases | null {
  try {
    const raw = localStorage.getItem(CACHE(cca2));
    return raw ? (JSON.parse(raw) as CountryPhrases) : null;
  } catch {
    return null;
  }
}

/** The phrasebook from the server, cached for offline use; the cached copy when the server can't be reached. */
async function fetchBook(cca2: string): Promise<{ data: CountryPhrases; offline: boolean } | null> {
  try {
    const r = await phrasesForCountry(cca2);
    if (!r.ok) throw new Error(r.error);
    try {
      localStorage.setItem(CACHE(cca2), JSON.stringify(r.data));
    } catch {
      // Storage full or blocked: the card just won't show offline.
    }
    return { data: r.data, offline: false };
  } catch {
    const cached = readCache(cca2);
    return cached ? { data: cached, offline: true } : null;
  }
}

/**
 * Essentials "Phrasebook": the shared phrasebook of the country's languages, essentials first.
 * Adding, editing and deleting change the shared phrases, so the Language page shows the same ones.
 */
export function CountryPhrasebook({ cca2 }: { cca2: string }) {
  const t = useTranslations();
  const [book, setBook] = useState<{ data: CountryPhrases; offline: boolean } | null>(null);
  const reload = useCallback(async () => {
    const r = await fetchBook(cca2);
    if (r) setBook(r);
  }, [cca2]);

  useEffect(() => {
    let live = true;
    fetchBook(cca2).then((r) => live && r && setBook(r));
    return () => {
      live = false;
    };
  }, [cca2]);

  const data = book?.data;
  const offline = Boolean(book?.offline);
  if (!data || data.migrationNeeded || !data.languages.length) return null;
  return (
    <section className="card flex flex-col gap-2 p-5" aria-label={t("language.tabs.phrasebook")}>
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Languages className="size-5 text-accent" /> {t("language.tabs.phrasebook")}
      </h2>
      {offline && (
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <WifiOff className="size-3.5" /> {t("countries.essentials.offlineCopy")}
        </p>
      )}
      {data.languages.map((g) => (
        <LanguageBook key={g.code} g={g} showTranslit={data.showTranslit} multi={data.languages.length > 1} offline={offline} onChanged={reload} />
      ))}
    </section>
  );
}

function LanguageBook({ g, showTranslit, multi, offline, onChanged }: { g: Group; showTranslit: boolean; multi: boolean; offline: boolean; onChanged: () => Promise<void> }) {
  const t = useTranslations();
  const speaker = useSpeech(g.code);
  const confirm = useConfirm();
  const [full, setFull] = useState<Phrase | null>(null);
  const [editing, setEditing] = useState<{ phrase: Phrase | null; draft: PhraseDraft } | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? t("common.somethingWrong"));
      if (done) toast.success(done);
      setEditing(null);
      await onChanged();
    });

  const save = (d: PhraseDraft) => {
    const phrase = editing?.phrase;
    if (phrase) return run(() => updatePhrase(phrase.id, d), tr("countries.essentials.phraseSaved"));
    run(async () => {
      const res = await createPhrase(g.code, d);
      // A new phrase is a favorite, so it stays on this card.
      return res.ok ? setPhraseFlags(res.data.id, { favorite: true }) : res;
    }, tr("countries.essentials.phraseAdded"));
  };

  const remove = async (p: Phrase) => {
    if (!(await confirm({ title: t("trips.deleteDialog.title", { title: p.english }), description: t("countries.essentials.deletePhraseBody", { language: g.name }), confirmLabel: t("countries.essentials.deletePhraseAction") }))) return;
    run(() => deletePhrase(p.id), tr("countries.essentials.phraseDeleted"));
  };

  const fill = () =>
    start(async () => {
      const res = await addEssentialPhrases(g.code);
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("language.countryPhrasebook.addedPhrasebook", { phrases: tr("units.phrases", { count: res.data.added }), name: g.name }));
      await onChanged();
    });

  return (
    <div>
      {multi && <h3 className="mt-1 text-sm font-semibold">{g.name}</h3>}
      {g.phrasebook.length ? (
        <ul className="divide-y divide-border">
          {g.phrasebook.map((p) => (
            <PhraseLine
              key={p.id}
              phrase={p}
              speaker={speaker}
              showTranslit={showTranslit}
              onFullscreen={setFull}
              extra={
                !offline && (
                  <>
                    <Button variant="ghost" size="icon-sm" aria-label={t("countries.essentials.editPhraseLabel", { phrase: p.english })} title={t("common.edit")} onClick={() => setEditing({ phrase: p, draft: { english: p.english, local_text: p.local_text, transliteration: p.transliteration, category: p.category, notes: p.notes, source: p.source } })}>
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={t("countries.essentials.deletePhraseLabel", { phrase: p.english })} title={t("common.delete")} onClick={() => remove(p)}>
                      <Trash2 />
                    </Button>
                  </>
                )
              }
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("language.countryPhrases.none", { language: g.name })}</p>
      )}
      {!offline && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {g.missingEssentials > 0 && (
            <Button size="sm" onClick={fill} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("common.add")} {tr("units.essentialPhrases", { count: g.missingEssentials })}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => setEditing({ phrase: null, draft: emptyDraft() })}>
            <Plus /> {t("language.phrasebook.addPhrase")}
          </Button>
          <Link href={`/language/${g.code}`} className="text-sm text-accent">
            {g.total ? t("language.countryPhrases.openPhrasebook", { language: g.name, count: g.total }) : t("language.countryPhrases.startPhrasebook", { language: g.name })}
          </Link>
        </div>
      )}
      {editing && (
        <PhraseDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          title={editing.phrase ? t("language.phrasebook.editPhrase") : t("countries.essentials.newPhrase", { language: g.name })}
          initial={editing.draft}
          lang={g.code}
          saving={pending}
          onSave={save}
        />
      )}
      <FullscreenPhrase phrase={full} speaker={speaker} showTranslit={showTranslit} onClose={() => setFull(null)} />
    </div>
  );
}
