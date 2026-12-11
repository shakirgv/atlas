"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CloudOff, Ear, Layers, RotateCcw, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { updateLanguage } from "@/actions/language";
import { CARD_DIRECTIONS, DIRECTION_LABEL, type CardDirection } from "@/lib/language/catalog";
import type { Card, Language, LanguageSettings, Phrase } from "@/lib/language/types";
import { answersMatch } from "@/lib/language/learn";
import { RATING_LABEL, buildQueue, previewInterval, review, type Rating, type SrsState } from "@/lib/srs";
import { cacheDeck, enqueue, flushQueue, readDeck, withQueued } from "@/lib/language/offline";
import { useHydrated, useOnline } from "@/lib/language/use-device";
import { fmtDate } from "@/lib/dates";
import { cn, uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox, Kbd, Progress, Switch } from "@/components/ui/misc";
import { EmptyState } from "@/components/common/empty-state";
import { VerificationLabel, type Speaker } from "./phrase-bits";

const toState = (c: Card): SrsState => ({ ease: c.ease, intervalDays: c.interval_days, reps: c.reps, lapses: c.lapses, dueAt: c.due_at, lastReviewAt: c.last_review_at });

type Result = { rating: Rating };

export function Flashcards({ language, phrases: serverPhrases, cards: serverCards, settings, newStartedToday, speaker, showTranslit }: { language: Language; phrases: Phrase[]; cards: Card[]; settings: LanguageSettings; newStartedToday: number; speaker: Speaker; showTranslit: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const code = language.code;
  const online = useOnline();
  const hydrated = useHydrated();
  const offline = !online;
  const [waiting, setWaiting] = useState(0);
  /** Card state changed in this session (also queued for sync). */
  const [changed, setChanged] = useState<Map<string, Card>>(new Map());
  const directions = language.directions ?? settings.directions;
  const typing = language.typing ?? settings.typing;
  const newPerDay = language.new_per_day ?? settings.new_per_day;

  // Online: the server deck, saved on this device for offline use. Offline: the saved deck.
  // Either way, reviews still waiting in the queue are applied on top.
  const base = useMemo(() => {
    const cached = online || !hydrated ? null : readDeck(code);
    const deck = cached ?? { phrases: serverPhrases, cards: serverCards };
    return { phrases: deck.phrases, cards: hydrated ? withQueued(deck.cards) : deck.cards };
  }, [online, hydrated, code, serverPhrases, serverCards]);
  const phrases = base.phrases;
  const cards = useMemo(() => base.cards.map((c) => changed.get(c.id) ?? c), [base.cards, changed]);

  useEffect(() => {
    if (online && serverPhrases.length) cacheDeck(code, { phrases: serverPhrases, cards: serverCards });
  }, [online, code, serverPhrases, serverCards]);

  // Upload queued reviews now and whenever the connection comes back.
  useEffect(() => {
    if (online) flushQueue().then(setWaiting);
  }, [online]);

  const phraseById = useMemo(() => new Map(phrases.map((p) => [p.id, p])), [phrases]);
  const activeCards = useMemo(() => cards.filter((c) => directions.includes(c.direction) && phraseById.has(c.phrase_id)), [cards, directions, phraseById]);

  const [session, setSession] = useState<{ queue: Card[]; index: number; results: Result[]; startedNew: number } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [typed, setTyped] = useState("");
  const [checked, setChecked] = useState<boolean | null>(null);
  // Set when a card is shown (begin, after each rating), for the minutes-studied total.
  const shownAt = useRef(0);

  const [now, setNow] = useState(() => new Date());
  const preview = buildQueue(
    activeCards.map((c) => ({ ...c, dueAt: c.due_at, lastReviewAt: c.last_review_at })),
    now,
    { newPerDay, newStartedToday },
  );
  const dueCount = preview.filter((c) => c.lastReviewAt).length;
  const newCount = preview.length - dueCount;

  const begin = () => {
    setNow(new Date());
    setSession({ queue: preview, index: 0, results: [], startedNew: 0 });
    setFlipped(false);
    setTyped("");
    setChecked(null);
    shownAt.current = Date.now();
  };

  const current = session && session.index < session.queue.length ? session.queue[session.index]! : null;
  const phrase = current ? phraseById.get(current.phrase_id) : null;
  const listening = current?.direction === "listening" && speaker.available;

  useEffect(() => {
    if (listening && phrase && !flipped) speaker.speak(phrase.local_text);
    // Only when a new card shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.index, listening]);

  const rate = useCallback(
    (rating: Rating) => {
      if (!session || !current) return;
      const at = new Date();
      const next = review(toState(current), rating, at);
      const updated: Card = { ...current, ease: next.ease, interval_days: next.intervalDays, reps: next.reps, lapses: next.lapses, due_at: next.dueAt, last_review_at: next.lastReviewAt };
      setChanged((m) => new Map(m).set(current.id, updated));
      enqueue({
        id: uid(),
        cardId: current.id,
        language: code,
        rating,
        reviewedAt: at.toISOString(),
        durationMs: Math.min(Date.now() - shownAt.current, 120_000),
        state: { ease: next.ease, intervalDays: next.intervalDays, reps: next.reps, lapses: next.lapses, dueAt: next.dueAt },
      });
      flushQueue().then(setWaiting);
      // "Again" shows the card once more at the end of this session.
      const queue = rating === 1 ? [...session.queue, updated] : session.queue;
      setSession({ ...session, queue, index: session.index + 1, results: [...session.results, { rating }], startedNew: session.startedNew + (current.last_review_at ? 0 : 1) });
      setFlipped(false);
      setTyped("");
      setChecked(null);
      shownAt.current = Date.now();
    },
    [session, current, code],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current || (e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === " ") {
        e.preventDefault();
        setFlipped(true);
      } else if (flipped && ["1", "2", "3", "4"].includes(e.key)) rate(Number(e.key) as Rating);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, flipped, rate]);

  const setDeckOption = async (patch: Parameters<typeof updateLanguage>[1]) => {
    const r = await updateLanguage(code, patch);
    if (!r.ok) toast.error(r.error);
    else router.refresh();
  };

  if (!activeCards.length && !session) {
    return (
      <div className="flex flex-col gap-4">
        <DeckOptions directions={directions} typing={typing} newPerDay={newPerDay} onChange={setDeckOption} />
        <EmptyState icon={Layers} title={t("language.flashcards.emptyTitle")} description={t("language.flashcards.emptyDescription")} />
      </div>
    );
  }

  // Finish summary
  if (session && !current) {
    const reviewed = session.results.length;
    const correct = session.results.filter((r) => r.rating >= 3).length;
    const upcoming = cards.filter((c) => directions.includes(c.direction) && c.last_review_at).map((c) => c.due_at).sort()[0];
    return (
      <div className="card mx-auto flex max-w-lg flex-col items-center gap-3 p-8 text-center">
        <CheckCircle2 className="size-10 text-visited" />
        <h2 className="text-2xl font-semibold">{t("language.flashcards.sessionDone")}</h2>
        <p className="text-muted">
          {t("language.flashcards.sessionSummary", { reviewed, percent: reviewed ? Math.round((correct / reviewed) * 100) : 0 })}
        </p>
        {upcoming && <p className="text-sm text-muted">{t("language.flashcards.nextDue", { date: fmtDate(upcoming, "d MMM, HH:mm") })}</p>}
        {waiting > 0 && (
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <CloudOff className="size-4" /> {t("language.flashcards.savedOffline", { count: waiting })}
          </p>
        )}
        <Button
          variant="secondary"
          onClick={() => {
            setSession(null);
            setNow(new Date());
            router.refresh();
          }}
        >
          <RotateCcw /> {t("language.flashcards.backToDeck")}
        </Button>
      </div>
    );
  }

  if (!session || !current || !phrase) {
    return (
      <div className="flex flex-col gap-4">
        <DeckOptions directions={directions} typing={typing} newPerDay={newPerDay} onChange={setDeckOption} />
        <div className="card flex flex-col items-start gap-3 p-6">
          <p className="text-lg">
            {t.rich("language.flashcards.dueAndNew", { due: dueCount, newCount, strong: (c) => <span className="font-semibold">{c}</span> })}
          </p>
          {offline && (
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <CloudOff className="size-4" /> {t("language.flashcards.offline")}
            </p>
          )}
          {waiting > 0 && <p className="text-sm text-muted">{t("language.flashcards.waitingSync", { count: waiting })}</p>}
          <Button onClick={begin} disabled={!preview.length}>
            {preview.length ? t("language.flashcards.startSession") : t("language.flashcards.nothingDue")}
          </Button>
          <p className="text-xs text-muted">
            {t.rich("language.flashcards.keys", { key: (c) => <Kbd>{c}</Kbd> })}
          </p>
        </div>
      </div>
    );
  }

  const dir: CardDirection = current.direction === "listening" && !speaker.available ? "local_en" : current.direction;
  const front =
    dir === "en_local" ? (
      <p className="text-2xl">{phrase.english}</p>
    ) : dir === "local_en" ? (
      <>
        <p lang={code} className="font-display text-4xl font-semibold">
          {phrase.local_text}
        </p>
        {showTranslit && phrase.transliteration && <p className="text-muted">{phrase.transliteration}</p>}
      </>
    ) : (
      <Button variant="soft" size="lg" onClick={() => speaker.speak(phrase.local_text)}>
        <Ear /> {t("language.flashcards.playAgain")}
      </Button>
    );
  const back = (
    <div className="flex flex-col items-center gap-1">
      {dir !== "en_local" && <p className="text-2xl">{phrase.english}</p>}
      {dir !== "local_en" && (
        <>
          <p lang={code} className="font-display text-4xl font-semibold">
            {phrase.local_text}
          </p>
          {showTranslit && phrase.transliteration && <p className="text-muted">{phrase.transliteration}</p>}
        </>
      )}
      {phrase.notes && <p className="mt-1 text-sm text-muted">{phrase.notes}</p>}
      <div className="mt-2 flex items-center gap-2">
        <VerificationLabel phrase={phrase} />
        {speaker.available && (
          <Button variant="ghost" size="icon-sm" aria-label={t("language.phraseBits.speak")} onClick={() => speaker.speak(phrase.local_text)}>
            <Volume2 />
          </Button>
        )}
      </div>
    </div>
  );
  const remaining = session.queue.length - session.index;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <div className="flex items-center gap-3 text-sm text-muted">
        <Progress value={(session.index / session.queue.length) * 100} className="flex-1" />
        <span className="tabular-nums">{t("language.flashcards.left", { count: remaining })}</span>
      </div>
      <div className="card flex min-h-[280px] flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="eyebrow">{DIRECTION_LABEL[dir]}</p>
        {front}
        {typing && !flipped && dir === "en_local" && (
          <form
            className="flex w-full max-w-sm gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setChecked(answersMatch(typed, phrase.local_text, phrase.transliteration));
              setFlipped(true);
            }}
          >
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t("language.flashcards.typePrompt")} aria-label={t("language.flashcards.yourAnswer")} autoFocus />
            <Button type="submit" variant="secondary">
              {t("language.flashcards.check")}
            </Button>
          </form>
        )}
        {flipped && (
          <>
            <hr className="w-full border-border" />
            {checked !== null && <p className={cn("text-sm font-medium", checked ? "text-visited" : "text-danger")}>{checked ? t("language.flashcards.correct") : t("language.flashcards.notQuite", { answer: typed })}</p>}
            {back}
          </>
        )}
      </div>
      {!flipped ? (
        <Button size="lg" onClick={() => setFlipped(true)}>
          {t("language.flashcards.showAnswer")}
        </Button>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {([1, 2, 3, 4] as Rating[]).map((r) => (
            <Button key={r} variant={r === 1 ? "danger" : r === 3 ? "primary" : "secondary"} className="h-auto flex-col py-2" onClick={() => rate(r)}>
              <span>{RATING_LABEL[r]}</span>
              <span className="text-[11px] opacity-80">
                {r} · {previewInterval(toState(current), r, now)}
              </span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function DeckOptions({ directions, typing, newPerDay, onChange }: { directions: CardDirection[]; typing: boolean; newPerDay: number; onChange: (p: { directions?: CardDirection[]; typing?: boolean; new_per_day?: number }) => void }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      {CARD_DIRECTIONS.map((d) => (
        <label key={d} className="flex items-center gap-2">
          <Checkbox
            checked={directions.includes(d)}
            onCheckedChange={(v) => {
              const next = v === true ? [...directions, d] : directions.filter((x) => x !== d);
              if (next.length) onChange({ directions: next });
            }}
          />
          {DIRECTION_LABEL[d]}
        </label>
      ))}
      <label className="flex items-center gap-2">
        <Switch checked={typing} onCheckedChange={(v) => onChange({ typing: v })} aria-label={t("language.flashcards.typingMode")} /> {t("language.flashcards.typingMode")}
      </label>
      <label className="flex items-center gap-2">
        {t("language.flashcards.newPerDay")}
        <Input type="number" min={0} max={200} defaultValue={newPerDay} onBlur={(e) => onChange({ new_per_day: Math.max(0, Math.min(200, Number(e.target.value) || 0)) })} className="h-8 w-20" />
      </label>
      <p className="w-full text-xs text-muted">{t("language.flashcards.directionHint")}</p>
    </div>
  );
}
