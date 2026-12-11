"use client";
import { tr } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadConversation } from "@/actions/ai";
import type { ChatItem } from "@/lib/ai/conversation";
import type { PageContext } from "@/lib/ai/context";
import type { ProposalView } from "@/lib/ai/proposals/types";
import type { ChatEvent } from "@/app/api/ai/chat/route";

export type AssistantItem = Extract<ChatItem, { kind: "assistant" }> & { streaming?: boolean };
export type UiItem = Extract<ChatItem, { kind: "user" }> | AssistantItem;
export type ChatError = { code: string; message: string };
export type ImageAttachment = { mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; base64: string; preview: string };

export function useChat(opts: { conversationId: string | null; source: "page" | "panel"; page: PageContext | null; onConversation?: (id: string, title?: string) => void }) {
  const [items, setItems] = useState<UiItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ChatError | null>(null);
  const [budget, setBudget] = useState<{ state: string; ratio: number | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const idRef = useRef<string | null>(opts.conversationId);
  const onConv = useRef(opts.onConversation);
  onConv.current = opts.onConversation;
  const pageRef = useRef(opts.page);
  pageRef.current = opts.page;

  // Load a conversation when the selected one changes (but not the one this hook just created).
  useEffect(() => {
    if (opts.conversationId === idRef.current && items.length) return;
    idRef.current = opts.conversationId;
    let live = true;
    const id = opts.conversationId;
    void Promise.resolve().then(async () => {
      if (!live) return;
      setError(null);
      if (!id) return setItems([]);
      setLoading(true);
      const r = await loadConversation(id);
      if (!live) return;
      setLoading(false);
      if (r.ok) setItems(r.data as UiItem[]);
      else setError({ code: "failed", message: r.error });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.conversationId]);

  const run = useCallback(
    async (body: { text?: string; images?: ImageAttachment[]; regenerate?: boolean }) => {
      if (busy) return;
      setError(null);
      setBusy(true);
      const assistantId = `a-${Date.now()}`;
      setItems((prev) => {
        let next = prev;
        if (body.regenerate) {
          const lastUser = prev.findLastIndex((i) => i.kind === "user");
          next = prev.slice(0, lastUser + 1);
        } else {
          next = [...prev, { kind: "user", id: `u-${Date.now()}`, text: body.text ?? "", images: body.images?.length ?? 0 }];
        }
        return [...next, { kind: "assistant", id: assistantId, text: "", tools: [], proposals: [], sources: [], streaming: true }];
      });
      const patch = (f: (a: AssistantItem) => AssistantItem) => setItems((prev) => prev.map((i) => (i.id === assistantId && i.kind === "assistant" ? f(i) : i)));
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            conversationId: idRef.current,
            text: body.text ?? "",
            images: (body.images ?? []).map(({ mediaType, base64 }) => ({ mediaType, base64 })),
            page: pageRef.current,
            client: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, now: new Date().toISOString() },
            source: opts.source,
            regenerate: Boolean(body.regenerate),
          }),
        });
        if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? tr("assistant.requestFailed"));
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as ChatEvent;
            if (ev.t === "meta") {
              setBudget(ev.budget);
              if (idRef.current !== ev.conversationId) {
                idRef.current = ev.conversationId;
                onConv.current?.(ev.conversationId);
              }
            } else if (ev.t === "text") patch((a) => ({ ...a, text: a.text + ev.d }));
            else if (ev.t === "tool") patch((a) => ({ ...a, tools: [...a.tools, ev.name] }));
            else if (ev.t === "proposal") patch((a) => ({ ...a, proposals: [...a.proposals, ev.proposal] }));
            else if (ev.t === "sources") patch((a) => ({ ...a, sources: [...a.sources, ...ev.items] }));
            else if (ev.t === "title") onConv.current?.(idRef.current!, ev.title);
            else if (ev.t === "error") setError({ code: ev.code, message: ev.message });
          }
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError({ code: "failed", message: e instanceof Error ? e.message : tr("assistant.requestFailed") });
      } finally {
        patch((a) => ({ ...a, streaming: false }));
        setItems((prev) => prev.filter((i) => !(i.id === assistantId && i.kind === "assistant" && !i.text && !i.proposals.length && !i.tools.length)));
        abortRef.current = null;
        setBusy(false);
      }
    },
    [busy, opts.source],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const updateProposal = useCallback((p: ProposalView) => {
    setItems((prev) => prev.map((i) => (i.kind === "assistant" && i.proposals.some((x) => x.id === p.id) ? { ...i, proposals: i.proposals.map((x) => (x.id === p.id ? p : x)) } : i)));
  }, []);

  const reset = useCallback(() => {
    idRef.current = null;
    setItems([]);
    setError(null);
  }, []);

  return { items, busy, loading, error, budget, send: (text: string, images: ImageAttachment[] = []) => run({ text, images }), regenerate: () => run({ regenerate: true }), stop, updateProposal, reset };
}
