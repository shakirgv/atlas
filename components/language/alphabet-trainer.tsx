"use client";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Grid3x3, SpellCheck, Signpost, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { saveAlphabetProgress } from "@/actions/language";
import { alphabetFor, answerLetter, letterKey, MASTERY_STREAK } from "@/lib/language/alphabets";
import type { AlphabetLetter, SignWord } from "@/lib/language/alphabets/types";
import type { AlphabetProgress, Language } from "@/lib/language/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Progress, Segmented } from "@/components/ui/misc";
import type { Speaker } from "./phrase-bits";

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
}

/** Four options: the right one plus three other distinct values. */
function options<T>(right: T, pool: T[], key: (t: T) => string) {
  const others = shuffle(pool.filter((p) => key(p) !== key(right))).filter((p, i, arr) => arr.findIndex((q) => key(q) === key(p)) === i);
  return shuffle([right, ...others.slice(0, 3)]);
}

export function AlphabetTrainer({ language, speaker }: { language: Language; speaker: Speaker }) {
  const t = useTranslations();
  const config = alphabetFor(language.code)!;
  const [mode, setMode] = useState<"grid" | "letters" | "signs">("grid");
  const [progress, setProgress] = useState<AlphabetProgress>(language.alphabet_progress ?? {});
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mastered = config.letters.filter((l) => progress[letterKey(l.letter)]?.mastered).length;

  const record = (l: AlphabetLetter, correct: boolean) => {
    const next = { ...progress, [letterKey(l.letter)]: answerLetter(progress[letterKey(l.letter)], correct) };
    setProgress(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const r = await saveAlphabetProgress(language.code, next);
      if (!r.ok) toast.error(r.error);
    }, 800);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "grid", label: t("language.alphabet.letters"), icon: <Grid3x3 className="size-4" /> },
            { value: "letters", label: t("language.alphabet.soundQuiz"), icon: <SpellCheck className="size-4" /> },
            { value: "signs", label: t("language.alphabet.readSigns"), icon: <Signpost className="size-4" /> },
          ]}
        />
        <div className="flex min-w-[220px] items-center gap-2 text-sm text-muted">
          <Progress value={(mastered / config.letters.length) * 100} className="flex-1" />
          <span className="tabular-nums">
            {t("language.alphabet.masteredCount", { mastered, total: config.letters.length })}
          </span>
        </div>
      </div>
      <p className="text-xs text-muted">
        {t("language.alphabet.intro", { alphabet: config.name, streak: MASTERY_STREAK })}
      </p>
      {mode === "grid" && <LetterGrid letters={config.letters} progress={progress} speaker={speaker} />}
      {mode === "letters" && <LetterQuiz letters={config.letters} speaker={speaker} onAnswer={record} />}
      {mode === "signs" && <SignQuiz words={config.signWords} speaker={speaker} />}
    </div>
  );
}

function LetterGrid({ letters, progress, speaker }: { letters: AlphabetLetter[]; progress: AlphabetProgress; speaker: Speaker }) {
  const t = useTranslations();
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
      {letters.map((l) => {
        const p = progress[letterKey(l.letter)];
        return (
          <li key={l.letter} className={cn("card flex flex-col gap-1.5 p-4", l.falseFriend && "ring-1 ring-planned/60")}>
            <div className="flex items-start justify-between gap-2">
              <span className="font-display text-4xl font-semibold">{l.letter}</span>
              <span className="flex items-center gap-1">
                {p?.mastered && <CheckCircle2 className="size-4 text-visited" aria-label={t("language.alphabet.mastered")} />}
                {speaker.available && (
                  <Button variant="ghost" size="icon-sm" aria-label={t("language.alphabet.speakLetter", { letter: l.letter })} onClick={() => speaker.speak(letterKey(l.letter))}>
                    <Volume2 />
                  </Button>
                )}
              </span>
            </div>
            <p className="text-sm">
              <span className="font-semibold">{l.sound}</span> · {l.hint}
            </p>
            {l.falseFriend && (
              <p className="flex items-center gap-1 text-xs text-[#b57a14] dark:text-planned">
                <AlertTriangle className="size-3.5" /> {l.falseFriend}
              </p>
            )}
            <button type="button" className="mt-1 flex items-center gap-1.5 text-start text-sm text-muted hover:text-ink" onClick={() => speaker.available && speaker.speak(l.example)} disabled={!speaker.available}>
              {speaker.available && <Volume2 className="size-3.5" />}
              <span>
                <span className="text-ink">{l.example}</span> ({l.exampleTranslit}) · {l.exampleMeaning}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function LetterQuiz({ letters, speaker, onAnswer }: { letters: AlphabetLetter[]; speaker: Speaker; onAnswer: (l: AlphabetLetter, correct: boolean) => void }) {
  const t = useTranslations();
  const pick = () => letters[Math.floor(Math.random() * letters.length)]!;
  const [q, setQ] = useState(pick);
  const opts = useMemo(() => options(q, letters, (l) => l.sound), [q, letters]);
  const [answer, setAnswer] = useState<AlphabetLetter | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const choose = (o: AlphabetLetter) => {
    if (answer) return;
    const correct = o.sound === q.sound;
    setAnswer(o);
    setScore((s) => ({ right: s.right + (correct ? 1 : 0), total: s.total + 1 }));
    onAnswer(q, correct);
  };
  return (
    <div className="card mx-auto flex w-full max-w-md flex-col items-center gap-4 p-6 text-center">
      <p className="eyebrow">{t("language.alphabet.whatSound")}</p>
      <p className="font-display text-7xl font-semibold">{q.letter}</p>
      <div className="grid w-full grid-cols-2 gap-2">
        {opts.map((o) => (
          <Button key={o.letter} variant={answer ? (o.sound === q.sound ? "primary" : o === answer ? "danger" : "secondary") : "secondary"} onClick={() => choose(o)} className="h-12 text-base">
            {o.sound}
          </Button>
        ))}
      </div>
      {answer && (
        <div className="flex flex-col items-center gap-2">
          <p className="text-sm">{q.hint}</p>
          <p className="text-sm text-muted">
            {q.example} ({q.exampleTranslit}) · {q.exampleMeaning}
          </p>
          {speaker.available && (
            <Button variant="ghost" size="sm" onClick={() => speaker.speak(q.example)}>
              <Volume2 /> {t("language.alphabet.hearIt")}
            </Button>
          )}
          <Button
            onClick={() => {
              setQ(pick());
              setAnswer(null);
            }}
          >
            {t("language.alphabet.nextLetter")}
          </Button>
        </div>
      )}
      <p className="text-xs text-muted">
        {t("language.alphabet.score", { right: score.right, total: score.total })}
      </p>
    </div>
  );
}

function SignQuiz({ words, speaker }: { words: SignWord[]; speaker: Speaker }) {
  const t = useTranslations();
  const [order] = useState(() => shuffle(words));
  const [i, setI] = useState(0);
  const q = order[i % order.length]!;
  const opts = useMemo(() => options(q, words, (w) => w.meaning), [q, words]);
  const [answer, setAnswer] = useState<SignWord | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  return (
    <div className="card mx-auto flex w-full max-w-md flex-col items-center gap-4 p-6 text-center">
      <p className="eyebrow">{t("language.alphabet.readSign")}</p>
      <p className="rounded-xl border-2 border-ink/80 bg-surface-2 px-6 py-3 font-display text-5xl font-semibold uppercase tracking-wide">{q.word}</p>
      <div className="grid w-full grid-cols-2 gap-2">
        {opts.map((o) => (
          <Button
            key={o.word}
            variant={answer ? (o.meaning === q.meaning ? "primary" : o === answer ? "danger" : "secondary") : "secondary"}
            className="h-auto min-h-12 whitespace-normal py-2"
            onClick={() => {
              if (answer) return;
              setAnswer(o);
              setScore((s) => ({ right: s.right + (o.meaning === q.meaning ? 1 : 0), total: s.total + 1 }));
            }}
          >
            {o.meaning}
          </Button>
        ))}
      </div>
      {answer && (
        <div className="flex flex-col items-center gap-2">
          <p className="text-lg">
            {q.word} = <span className="font-semibold">{q.translit}</span>
          </p>
          {speaker.available && (
            <Button variant="ghost" size="sm" onClick={() => speaker.speak(q.word)}>
              <Volume2 /> {t("language.alphabet.hearIt")}
            </Button>
          )}
          <Button
            onClick={() => {
              setI(i + 1);
              setAnswer(null);
            }}
          >
            {t("language.alphabet.nextSign")}
          </Button>
        </div>
      )}
      <p className="text-xs text-muted">
        {t("language.alphabet.score", { right: score.right, total: score.total })}
      </p>
    </div>
  );
}
