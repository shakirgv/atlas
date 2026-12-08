"use client";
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
      <Button variant="ghost" size="icon-sm" aria-label={p.favorite ? "Remove from favorites" : "Add to favorites"} aria-pressed={p.favorite} onClick={() => run(() => setPhraseFlags(p.id, { favorite: !p.favorite }))}>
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
          {deckPhraseIds.has(p.id) && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px]">In deck</span>}
        </div>
      </div>
      <SpeakButton speaker={speaker} text={p.local_text} />
      <RecordButton phraseId={p.id} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="More">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setEditing({ phrase: p, draft: { english: p.english, local_text: p.local_text, transliteration: p.transliteration, category: p.category, notes: p.notes, source: p.source } })}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run(() => setPhraseFlags(p.id, { verified: !p.verified }), p.verified ? "Marked not verified" : "Marked verified")}>
            <BadgeCheck /> {p.verified ? "Mark not verified" : "Mark verified"}
          </DropdownMenuItem>
          {deckPhraseIds.has(p.id) ? (
            <DropdownMenuItem onSelect={() => run(() => removeFromDeck(p.id), "Removed from flashcards")}>
              <BookPlus /> Remove from flashcards
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => run(() => addToDeck(lang, { phraseIds: [p.id] }), "Added to flashcards")}>
              <BookPlus /> Add to flashcards
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setFull(p)}>
            <Maximize2 /> Show full-screen
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            destructive
            onSelect={async () => {
              if (await confirm({ title: "Delete this phrase?", description: `“${p.english}” and its flashcards will be removed.`, confirmLabel: "Delete", destructive: true })) run(() => deletePhrase(p.id));
            }}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setEditing({ phrase: null, draft: emptyDraft() })}>
          <Plus /> Add phrase
        </Button>
        {aiOn && (
          <Button variant="secondary" onClick={() => setTranslateOpen(true)}>
            <Wand2 /> Translate &amp; add
          </Button>
        )}
        {aiOn && phrases.length < 20 && (
          <Button variant="secondary" onClick={loadStarter} disabled={starterLoading}>
            {starterLoading ? <Loader2 className="animate-spin" /> : <Sparkles />} Starter pack
          </Button>
        )}
        <Button variant="secondary" asChild>
          <Link href={`/language/${lang}/print`}>
            <Printer /> Print
          </Link>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary">
              <BookPlus /> Add to deck
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => run(() => addToDeck(lang, { favorites: true }), "Favorites added to flashcards")}>Add favorites</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => run(() => addToDeck(lang, { all: true }), "All phrases added to flashcards")}>Add all phrases</DropdownMenuItem>
            <DropdownMenuSeparator />
            {PHRASE_CATEGORIES.filter((c) => phrases.some((p) => p.category === c)).map((c) => (
              <DropdownMenuItem key={c} onSelect={() => run(() => addToDeck(lang, { category: c }), `${c} added to flashcards`)}>
                Add category: {c}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {pending && <Loader2 className="size-4 animate-spin text-muted" aria-label="Saving" />}
      </div>

      <div className="flex flex-col gap-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Search phrases" className="pl-9" aria-label="Search phrases" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip active={f.favorites} onClick={() => setF({ ...f, favorites: !f.favorites })}>
            <Star className="size-3.5" /> Favorites
          </FilterChip>
          <NativeSelect value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Category" className="h-8 w-auto text-sm">
            <option value="">All categories</option>
            {PHRASE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
          <NativeSelect value={f.verification} onChange={(e) => setF({ ...f, verification: e.target.value as Filter["verification"] })} aria-label="Verification" className="h-8 w-auto text-sm">
            <option value="">Verified or not</option>
            <option value="verified">Verified</option>
            <option value="unverified">Not verified</option>
          </NativeSelect>
          <NativeSelect value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as Filter["source"] })} aria-label="Source" className="h-8 w-auto text-sm">
            <option value="">Any source</option>
            <option value="manual">Manual</option>
            <option value="ai">AI</option>
            <option value="migrated">Migrated</option>
          </NativeSelect>
        </div>
      </div>

      {phrases.length === 0 ? (
        <EmptyState icon={Languages} title={`No ${language.name} phrases yet`} description={aiOn ? "Add your own, translate one with AI, or review a starter pack." : "Add your first phrase."} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted">No phrases match these filters.</p>
      ) : (
        <div className="flex flex-col gap-5">
          {favorites.length > 0 && (
            <section className="card p-4" aria-label="Favorites">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Star className="size-4 fill-planned text-planned" /> Favorites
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
        <PhraseDialog key={editing.phrase?.id ?? "new"} open onOpenChange={(o) => !o && setEditing(null)} title={editing.phrase ? "Edit phrase" : "Add phrase"} initial={editing.draft} lang={lang} onSave={save} saving={pending} />
      )}
      <FullscreenPhrase phrase={full} speaker={speaker} showTranslit={showTranslit} onClose={() => setFull(null)} />
      {translateOpen && <TranslateDialog lang={lang} name={language.name} onClose={() => setTranslateOpen(false)} />}
      {starter && (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && setStarter(null)}
          title={`${language.name} starter pack`}
          description="Written by AI and not verified. Untick or edit anything, then save. Nothing is saved until you confirm."
          className="max-w-2xl"
          footer={
            <>
              <Button variant="secondary" onClick={() => setStarter(null)}>
                Discard
              </Button>
              <Button
                disabled={pending || !starter.selected.some(Boolean)}
                onClick={() =>
                  start(async () => {
                    const r = await savePhrases(lang, starter.drafts.filter((_, i) => starter.selected[i]));
                    if (!r.ok) return void toast.error(r.error);
                    toast.success(`Saved ${r.data.ids.length} phrases${r.data.skipped ? ` (${r.data.skipped} already there)` : ""}`);
                    setStarter(null);
                    router.refresh();
                  })
                }
              >
                Save {starter.selected.filter(Boolean).length} phrases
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
    toast.success(r.data.ids.length ? "Phrase saved" : "That phrase is already in the phrasebook");
    router.refresh();
    onClose();
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Translate & add · ${name}`}
      description="English, Azerbaijani, or paste text in the foreign language."
      className="max-w-xl"
      footer={
        result ? (
          <>
            <Button variant="secondary" onClick={() => setResult(null)}>
              Back
            </Button>
            <Button onClick={save} disabled={busy || !result.english.trim() || !result.local_text.trim()}>
              Save phrase
            </Button>
          </>
        ) : (
          <Button onClick={go} disabled={busy || !text.trim()}>
            {busy ? <Loader2 className="animate-spin" /> : <Wand2 />} Translate
          </Button>
        )
      }
    >
      {result ? (
        <div className="flex flex-col gap-3">
          <VerificationLabel phrase={{ source: "ai", verified: false }} />
          {result.literal && (
            <p className="text-sm text-muted">
              Literally: <span className="text-ink">{result.literal}</span>
            </p>
          )}
          <PhraseFields value={result} onChange={(d) => setResult({ ...result, ...d })} lang={lang} />
        </div>
      ) : (
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={500} placeholder="Where is the nearest metro station?" aria-label="Text to translate" autoFocus />
      )}
    </ResponsiveDialog>
  );
}
