"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BadgeCheck, BookPlus, Languages, Loader2, Maximize2, MoreHorizontal, Pencil, Plus, Printer, Search, Sparkles, Star, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { addToDeck, createPhrase, deletePhrase, removeFromDeck, savePhrases, setPhraseFlags, starterPack, translatePhrase, updatePhrase, type Translation } from "@/actions/language";
import { PHRASE_CATEGORIES } from "@/lib/language/catalog";
import type { Language, Phrase, PhraseDraft } from "@/lib/language/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FilterChip } from "@/components/ui/misc";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/common/empty-state";
import { FullscreenPhrase, RecordButton, SpeakButton, VerificationLabel, type Speaker } from "./phrase-bits";
import { DraftReviewList, PhraseDialog, PhraseFields, emptyDraft } from "./phrase-editor";

type Filter = { q: string; category: string; favorites: boolean; verification: "" | "verified" | "unverified"; source: "" | "manual" | "ai" | "migrated" };

export function Phrasebook({ language, phrases, deckPhraseIds, speaker, showTranslit, aiOn }: { language: Language; phrases: Phrase[]; deckPhraseIds: Set<string>; speaker: Speaker; showTranslit: boolean; aiOn: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const confirm = useConfirm();
  const [pending, start] = useTransition();
  const [f, setF] = useState<Filter>({ q: "", category: "", favorites: false, verification: "", source: "" });
  const [editing, setEditing] = useState<{ phrase: Phrase | null; draft: PhraseDraft } | null>(null);
  const [full, setFull] = useState<Phrase | null>(null);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [starter, setStarter] = useState<{ drafts: PhraseDraft[]; selected: boolean[] } | null>(null);
  const [starterLoading, setStarterLoading] = useState(false);
  const lang = language.code;

  const shown = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return phrases.filter(
      (p) =>
        (!q || [p.english, p.local_text, p.transliteration ?? "", p.notes ?? ""].some((s) => s.toLowerCase().includes(q))) &&
        (!f.category || p.category === f.category) &&
        (!f.favorites || p.favorite) &&
        (!f.verification || (f.verification === "verified") === p.verified) &&
        (!f.source || p.source === f.source),
    );
  }, [phrases, f]);
  const favorites = shown.filter((p) => p.favorite);
  const groups = PHRASE_CATEGORIES.map((c) => ({ category: c, items: shown.filter((p) => !p.favorite && p.category === c) })).filter((g) => g.items.length);
  const other = shown.filter((p) => !p.favorite && !(PHRASE_CATEGORIES as readonly string[]).includes(p.category));
  if (other.length) groups.push({ category: "Custom", items: other });

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error);
      else {
        if (done) toast.success(done);
        router.refresh();
      }
    });

  const save = (d: PhraseDraft) => {
    const id = editing?.phrase?.id;
    start(async () => {
      const r = id ? await updatePhrase(id, d) : await createPhrase(lang, d);
      if (!r.ok) return void toast.error(r.error);
      setEditing(null);
      router.refresh();
    });
  };

  const loadStarter = async () => {
    setStarterLoading(true);
    const r = await starterPack(lang);
    setStarterLoading(false);
    if (!r.ok) return void toast.error(r.error);
    setStarter({ drafts: r.data, selected: r.data.map(() => true) });
  };

  const row = (p: Phrase) => (
    <li key={p.id} className="flex items-start gap-2 py-3">
      <Button variant="ghost" size="icon-sm" aria-label={p.favorite ? t("language.phrasebook.removeFavorite") : t("language.phrasebook.addFavorite")} aria-pressed={p.favorite} onClick={() => run(() => setPhraseFlags(p.id, { favorite: !p.favorite }))}>
        <Star className={cn(p.favorite && "fill-planned text-planned")} />
      </Button>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted">{p.english}</p>
        <p lang={lang} className="text-xl font-medium leading-snug">
          {p.local_text}
        </p>
        {showTranslit && p.transliteration && <p className="text-sm text-muted">{p.transliteration}</p>}
        {p.notes && <p className="mt-0.5 text-xs text-muted">{p.notes}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <VerificationLabel phrase={p} />
          {deckPhraseIds.has(p.id) && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px]">{t("language.phrasebook.inDeck")}</span>}
        </div>
      </div>
      <SpeakButton speaker={speaker} text={p.local_text} />
      <RecordButton phraseId={p.id} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t("common.more")}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setEditing({ phrase: p, draft: { english: p.english, local_text: p.local_text, transliteration: p.transliteration, category: p.category, notes: p.notes, source: p.source } })}>
            <Pencil /> {t("common.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(() => setPhraseFlags(p.id, { verified: !p.verified }), p.verified ? tr("language.phrasebook.markedUnverified") : tr("language.phrasebook.markedVerified"))}>
            <BadgeCheck /> {p.verified ? t("language.phrasebook.markUnverified") : t("language.phrasebook.markVerified")}
          </DropdownMenuItem>
          {deckPhraseIds.has(p.id) ? (
            <DropdownMenuItem onSelect={() => run(() => removeFromDeck(p.id), tr("language.phrasebook.removedFromCards"))}>
              <BookPlus /> {t("language.phrasebook.removeFromCards")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => run(() => addToDeck(lang, { phraseIds: [p.id] }), tr("language.phrasebook.addedToCards"))}>
              <BookPlus /> {t("language.phrasebook.addToCards")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setFull(p)}>
            <Maximize2 /> {t("language.phraseBits.fullScreen")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            destructive
            onSelect={async () => {
              if (await confirm({ title: t("language.phrasebook.deleteTitle"), description: t("language.phrasebook.deleteBody", { phrase: p.english }), confirmLabel: t("common.delete"), destructive: true })) run(() => deletePhrase(p.id));
            }}
          >
            <Trash2 /> {t("common.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setEditing({ phrase: null, draft: emptyDraft() })}>
          <Plus /> {t("language.phrasebook.addPhrase")}
        </Button>
        {aiOn && (
          <Button variant="secondary" onClick={() => setTranslateOpen(true)}>
            <Wand2 /> {t("language.phrasebook.translateAndAdd")}
          </Button>
        )}
        {aiOn && phrases.length < 20 && (
          <Button variant="secondary" onClick={loadStarter} disabled={starterLoading}>
            {starterLoading ? <Loader2 className="animate-spin" /> : <Sparkles />} {t("language.phrasebook.starterPack")}
          </Button>
        )}
        <Button variant="secondary" asChild>
          <Link href={`/language/${lang}/print`}>
            <Printer /> {t("common.print")}
          </Link>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary">
              <BookPlus /> {t("language.phrasebook.addToDeck")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => run(() => addToDeck(lang, { favorites: true }), tr("language.phrasebook.favoritesAdded"))}>{t("language.phrasebook.addFavorites")}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => run(() => addToDeck(lang, { all: true }), tr("language.phrasebook.allAdded"))}>{t("language.phrasebook.addAll")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            {PHRASE_CATEGORIES.filter((c) => phrases.some((p) => p.category === c)).map((c) => (
              <DropdownMenuItem key={c} onSelect={() => run(() => addToDeck(lang, { category: c }), `${c} added to flashcards`)}>
                {t("language.phrasebook.addCategory", { category: c })}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {pending && <Loader2 className="size-4 animate-spin text-muted" aria-label={t("language.phrasebook.saving")} />}
      </div>

      <div className="flex flex-col gap-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={t("language.phrasebook.search")} className="ps-9" aria-label={t("language.phrasebook.search")} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip active={f.favorites} onClick={() => setF({ ...f, favorites: !f.favorites })}>
            <Star className="size-3.5" /> {t("language.phrasebook.favorites")}
          </FilterChip>
          <NativeSelect value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label={t("common.category")} className="h-8 w-auto text-sm">
            <option value="">{t("common.allCategories")}</option>
            {PHRASE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
          <NativeSelect value={f.verification} onChange={(e) => setF({ ...f, verification: e.target.value as Filter["verification"] })} aria-label={t("language.phrasebook.verification")} className="h-8 w-auto text-sm">
            <option value="">{t("language.phrasebook.verifiedOrNot")}</option>
            <option value="verified">{t("language.sources.verified")}</option>
            <option value="unverified">{t("language.phrasebook.notVerified")}</option>
          </NativeSelect>
          <NativeSelect value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as Filter["source"] })} aria-label={t("language.phrasebook.source")} className="h-8 w-auto text-sm">
            <option value="">{t("language.phrasebook.anySource")}</option>
            <option value="manual">{t("language.sources.manual")}</option>
            <option value="ai">{t("language.sources.ai")}</option>
            <option value="migrated">{t("language.sources.migrated")}</option>
          </NativeSelect>
        </div>
      </div>

      {phrases.length === 0 ? (
        <EmptyState icon={Languages} title={t("language.phrasebook.emptyTitle", { language: language.name })} description={aiOn ? t("language.phrasebook.emptyDescriptionAi") : t("language.phrasebook.emptyDescription")} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted">{t("language.phrasebook.noMatch")}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {favorites.length > 0 && (
            <section className="card p-4" aria-label={t("language.phrasebook.favorites")}>
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Star className="size-4 fill-planned text-planned" /> {t("language.phrasebook.favorites")}
              </h2>
              <ul className="divide-y divide-border">{favorites.map(row)}</ul>
            </section>
          )}
          {groups.map((g) => (
            <section key={g.category} className="card p-4" aria-label={g.category}>
              <h2 className="text-lg font-semibold">
                {g.category} <span className="text-sm font-normal text-muted">{g.items.length}</span>
              </h2>
              <ul className="divide-y divide-border">{g.items.map(row)}</ul>
            </section>
          ))}
        </div>
      )}

      {editing && (
        <PhraseDialog key={editing.phrase?.id ?? "new"} open onOpenChange={(o) => !o && setEditing(null)} title={editing.phrase ? t("language.phrasebook.editPhrase") : t("language.phrasebook.addPhrase")} initial={editing.draft} lang={lang} onSave={save} saving={pending} />
      )}
      <FullscreenPhrase phrase={full} speaker={speaker} showTranslit={showTranslit} onClose={() => setFull(null)} />
      {translateOpen && <TranslateDialog lang={lang} name={language.name} onClose={() => setTranslateOpen(false)} />}
      {starter && (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && setStarter(null)}
          title={t("language.phrasebook.starterTitle", { language: language.name })}
          description={t("language.phrasebook.starterDescription")}
          className="max-w-2xl"
          footer={
            <>
              <Button variant="secondary" onClick={() => setStarter(null)}>
                {t("common.discard")}
              </Button>
              <Button
                disabled={pending || !starter.selected.some(Boolean)}
                onClick={() =>
                  start(async () => {
                    const r = await savePhrases(lang, starter.drafts.filter((_, i) => starter.selected[i]));
                    if (!r.ok) return void toast.error(r.error);
                    toast.success(`${tr("language.phrasebook.savedPhrases", { count: r.data.ids.length })}${r.data.skipped ? ` ${tr("language.phrasebook.alreadyThere", { count: r.data.skipped })}` : ""}`);
                    setStarter(null);
                    router.refresh();
                  })
                }
              >
                {t("language.phrasebook.savePhrases2", { filter: starter.selected.filter(Boolean).length })}
              </Button>
            </>
          }
        >
          <DraftReviewList
            drafts={starter.drafts}
            selected={starter.selected}
            lang={lang}
            onChange={(i, d) => setStarter({ ...starter, drafts: starter.drafts.map((x, j) => (j === i ? d : x)) })}
            onSelect={(i, v) => setStarter({ ...starter, selected: starter.selected.map((x, j) => (j === i ? v : x)) })}
          />
        </ResponsiveDialog>
      )}
    </div>
  );
}

function TranslateDialog({ lang, name, onClose }: { lang: string; name: string; onClose: () => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [text, setText] = useState("");
  const [result, setResult] = useState<Translation | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await translatePhrase(lang, text);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setResult(r.data);
  };
  const save = async () => {
    if (!result) return;
    setBusy(true);
    const { literal: _literal, ...draft } = result;
    const r = await savePhrases(lang, [draft]);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.data.ids.length ? t("language.phrasebook.phraseSaved") : t("language.phrasebook.alreadyInBook"));
    router.refresh();
    onClose();
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("language.phrasebook.translateTitle", { language: name })}
      description={t("language.phrasebook.translateDescription")}
      className="max-w-xl"
      footer={
        result ? (
          <>
            <Button variant="secondary" onClick={() => setResult(null)}>
              {t("common.back")}
            </Button>
            <Button onClick={save} disabled={busy || !result.english.trim() || !result.local_text.trim()}>
              {t("language.phrasebook.savePhrase")}
            </Button>
          </>
        ) : (
          <Button onClick={go} disabled={busy || !text.trim()}>
            {busy ? <Loader2 className="animate-spin" /> : <Wand2 />} {t("language.phrasebook.translate")}
          </Button>
        )
      }
    >
      {result ? (
        <div className="flex flex-col gap-3">
          <VerificationLabel phrase={{ source: "ai", verified: false }} />
          {result.literal && (
            <p className="text-sm text-muted">
              {t.rich("language.phrasebook.literallyRich", { text: result.literal, ink: (c) => <span className="text-ink">{c}</span> })}
            </p>
          )}
          <PhraseFields value={result} onChange={(d) => setResult({ ...result, ...d })} lang={lang} />
        </div>
      ) : (
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={500} placeholder={t("language.phrasebook.translatePlaceholder")} aria-label={t("language.phrasebook.textToTranslate")} autoFocus />
      )}
    </ResponsiveDialog>
  );
}
