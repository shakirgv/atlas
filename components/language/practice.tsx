"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookmarkPlus, Flag, Loader2, Mic, MicOff, Send, Sparkles, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { practiceTurn, savePhrases, type PracticeTurn } from "@/actions/language";
import { SCENARIOS, speechTag } from "@/lib/language/catalog";
import type { Language, PhraseDraft } from "@/lib/language/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Segmented, Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { VerificationLabel, type Speaker } from "./phrase-bits";
import { DraftReviewList, PhraseDialog } from "./phrase-editor";

type Line = { role: "ai"; turn: PracticeTurn } | { role: "me"; text: string; correction: PracticeTurn["correction"] | null };

type Recognition = { lang: string; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void };

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function Practice({ language, speaker }: { language: Language; speaker: Speaker }) {
  const tx = useTranslations();
  const router = useRouter();
  const code = language.code;
  const [scenario, setScenario] = useState<string>(SCENARIOS[0]);
  const [custom, setCustom] = useState("");
  const [level, setLevel] = useState<"beginner" | "intermediate">("beginner");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [helpers, setHelpers] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [listening, setListening] = useState(false);
  const [saving, setSaving] = useState<PhraseDraft | null>(null);
  const [summary, setSummary] = useState<{ drafts: PhraseDraft[]; selected: boolean[] } | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const Rec = recognitionCtor();
  const lastAi = [...lines].reverse().find((l): l is Extract<Line, { role: "ai" }> => l.role === "ai");
  const theScenario = scenario === "custom" ? custom.trim() : scenario;

  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), [lines.length]);

  const send = async (message: string | null) => {
    setBusy(true);
    const r = await practiceTurn({ conversationId, language: code, scenario: theScenario, level, message });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setConversationId(r.data.conversationId);
    const t = r.data.turn;
    setLines((ls) => {
      const next = [...ls];
      if (message) {
        const i = next.length - 1;
        if (next[i]?.role === "me") next[i] = { role: "me", text: message, correction: t.correction };
      }
      return [...next, { role: "ai", turn: t }];
    });
    if (autoSpeak && speaker.available) speaker.speak(t.reply.local);
  };

  const submit = () => {
    const m = text.trim();
    if (!m || busy) return;
    setLines((ls) => [...ls, { role: "me", text: m, correction: null }]);
    setText("");
    void send(m);
  };

  const listen = () => {
    if (!Rec) return;
    if (listening) return recRef.current?.stop();
    const r = new Rec();
    r.lang = speechTag(code);
    r.interimResults = false;
    r.onresult = (e) => setText((t) => `${t} ${e.results[0]?.[0]?.transcript ?? ""}`.trim());
    r.onend = r.onerror = () => setListening(false);
    recRef.current = r;
    setListening(true);
    r.start();
  };

  const finish = () => {
    const vocab = lastAi?.turn.vocabulary ?? [];
    if (!vocab.length) return void toast(tx("language.practice.noNewWords"));
    setSummary({ drafts: vocab.map((v) => ({ ...v, source: "ai" as const })), selected: vocab.map(() => true) });
  };

  if (!conversationId && !busy) {
    return (
      <div className="card mx-auto flex max-w-xl flex-col gap-4 p-6">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Sparkles className="size-5 text-accent" /> {tx("language.practice.title")}
        </h2>
        <p className="text-sm text-muted">{tx("language.practice.description", { language: language.name })}</p>
        <label className="flex flex-col gap-1 text-sm">
          {tx("language.practice.scenario")}
          <NativeSelect value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {SCENARIOS.map((s) => (
              <option key={s}>{s}</option>
            ))}
            <option value="custom">{tx("language.practice.custom")}</option>
          </NativeSelect>
        </label>
        {scenario === "custom" && <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={tx("language.scenarios.sim")} maxLength={200} aria-label={tx("language.practice.customScenario")} />}
        <Segmented value={level} onChange={setLevel} options={[{ value: "beginner", label: tx("language.practice.beginner") }, { value: "intermediate", label: tx("language.practice.intermediate") }]} />
        <Button onClick={() => send(null)} disabled={theScenario.length < 3}>
          {tx("common.start")}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <span className="font-medium">{theScenario}</span>
        <label className="flex items-center gap-2 text-muted">
          <Switch checked={helpers} onCheckedChange={setHelpers} aria-label={tx("language.practice.showTranslitAndTranslation")} /> {tx("language.practice.translitAndTranslation")}
        </label>
        {speaker.available && (
          <label className="flex items-center gap-2 text-muted">
            <Switch checked={autoSpeak} onCheckedChange={setAutoSpeak} aria-label={tx("language.practice.speakAiLines")} /> {tx("language.practice.speakAiLines")}
          </label>
        )}
        <Button variant="secondary" size="sm" className="ms-auto" onClick={finish} disabled={busy}>
          <Flag /> {tx("common.finish")}
        </Button>
      </div>

      <ol className="flex flex-col gap-3">
        {lines.map((l, i) =>
          l.role === "ai" ? (
            <li key={i} className="card max-w-[85%] self-start p-4">
              <div className="flex items-start gap-2">
                <p lang={code} className="flex-1 text-lg">
                  {l.turn.reply.local}
                </p>
                {speaker.available && (
                  <Button variant="ghost" size="icon-sm" aria-label={tx("language.phraseBits.speak")} onClick={() => speaker.speak(l.turn.reply.local)}>
                    <Volume2 />
                  </Button>
                )}
              </div>
              {helpers && (
                <>
                  {l.turn.reply.transliteration && <p className="text-sm text-muted">{l.turn.reply.transliteration}</p>}
                  <p className="text-sm text-muted italic">{l.turn.reply.english}</p>
                </>
              )}
              <VerificationLabel phrase={{ source: "ai", verified: false }} className="mt-2" />
            </li>
          ) : (
            <li key={i} className="flex max-w-[85%] flex-col items-end gap-1.5 self-end">
              <p lang={code} className="rounded-2xl bg-accent-soft px-4 py-2 text-lg">
                {l.text}
              </p>
              {l.correction && (
                <div className="card w-full p-3 text-sm">
                  {l.correction.better.trim() !== l.correction.original.trim() ? (
                    <p>
                      <span className="text-muted line-through">{l.correction.original}</span> → <span lang={code} className="font-medium">{l.correction.better}</span>
                    </p>
                  ) : (
                    <p className="font-medium">{tx("language.practice.looksGood")}</p>
                  )}
                  <p className="text-muted">{l.correction.explanation}</p>
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => setSaving({ english: "", local_text: l.correction!.better, transliteration: null, category: "Custom", notes: l.correction!.explanation, source: "ai" })}
                  >
                    <BookmarkPlus className="size-3.5" /> {tx("language.practice.saveAsPhrase")}
                  </Button>
                </div>
              )}
            </li>
          ),
        )}
        {busy && (
          <li className="flex items-center gap-2 self-start text-sm text-muted">
            <Loader2 className="size-4 animate-spin" /> {tx("assistant.thinking")}
          </li>
        )}
      </ol>
      {lastAi?.turn.done && <p className="text-center text-sm text-muted">{tx("language.practice.ended")}</p>}
      <div ref={endRef} />
      {lastAi && (
        <Button
          variant="link"
          size="sm"
          className="self-start"
          onClick={() => setSaving({ english: lastAi.turn.reply.english, local_text: lastAi.turn.reply.local, transliteration: lastAi.turn.reply.transliteration, category: "Custom", notes: null, source: "ai" })}
        >
          <BookmarkPlus className="size-3.5" /> {tx("language.practice.saveLastLine")}
        </Button>
      )}

      <form
        className="sticky bottom-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("language.practice.replyIn", { language: language.name })} lang={code} aria-label={tx("language.practice.yourReply")} disabled={busy} />
        {Rec && (
          <Button type="button" variant="secondary" size="icon" onClick={listen} aria-label={listening ? tx("language.practice.stopListening") : tx("language.practice.speakReply")} className={cn(listening && "text-danger")}>
            {listening ? <MicOff /> : <Mic />}
          </Button>
        )}
        <Button type="submit" size="icon" disabled={busy || !text.trim()} aria-label={tx("common.send")}>
          <Send />
        </Button>
      </form>

      {saving && (
        <PhraseDialog
          open
          onOpenChange={(o) => !o && setSaving(null)}
          title={tx("language.practice.saveAsPhrase")}
          initial={saving}
          lang={code}
          saving={busy}
          onSave={async (d) => {
            const r = await savePhrases(code, [d]);
            if (!r.ok) return void toast.error(r.error);
            toast.success(r.data.ids.length ? tx("language.practice.savedToBook") : tx("language.practice.alreadyInBook"));
            setSaving(null);
            router.refresh();
          }}
        />
      )}
      {summary && (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && setSummary(null)}
          title={tx("language.practice.newWords")}
          description={tx("language.practice.newWordsDescription")}
          className="max-w-2xl"
          footer={
            <>
              <Button variant="secondary" onClick={() => setSummary(null)}>
                {tx("common.notNow")}
              </Button>
              <Button
                disabled={!summary.selected.some(Boolean)}
                onClick={async () => {
                  const r = await savePhrases(code, summary.drafts.filter((_, i) => summary.selected[i]), { addToDeck: true });
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(`${tx("language.practice.addedToDeck", { count: r.data.ids.length })}${r.data.skipped ? ` ${tx("language.phrasebook.alreadyThere", { count: r.data.skipped })}` : ""}`);
                  setSummary(null);
                  router.refresh();
                }}
              >
                {tx("language.practice.addToDeck", { count: summary.selected.filter(Boolean).length })}
              </Button>
            </>
          }
        >
          <DraftReviewList
            drafts={summary.drafts}
            selected={summary.selected}
            lang={code}
            onChange={(i, d) => setSummary({ ...summary, drafts: summary.drafts.map((x, j) => (j === i ? d : x)) })}
            onSelect={(i, v) => setSummary({ ...summary, selected: summary.selected.map((x, j) => (j === i ? v : x)) })}
          />
        </ResponsiveDialog>
      )}
    </div>
  );
}
