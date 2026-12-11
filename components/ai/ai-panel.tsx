"use client";
import { useTranslations } from "next-intl";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Maximize2, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatView } from "./chat-view";
import { quickActionsFor, usePageContext, useSuggestions } from "./page-context";

const OPEN_KEY = "atlas-ai-panel-open";
const WIDTH_KEY = "atlas-ai-panel-width";
const CONV_KEY = "atlas-ai-panel-conversation";

type PanelCtx = { open: boolean; setOpen: (o: boolean) => void; toggle: () => void };
const Ctx = createContext<PanelCtx | null>(null);

export function useAiPanel() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAiPanel outside AiPanelProvider");
  return c;
}

/** Holds the panel's open state (remembered) and the Ctrl/Cmd+J shortcut. */
export function AiPanelProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpenState] = useState(false);
  // Read after mount (localStorage), so server and first client render agree.
  useEffect(() => {
    const id = requestAnimationFrame(() => setOpenState(localStorage.getItem(OPEN_KEY) === "1"));
    return () => cancelAnimationFrame(id);
  }, []);
  const setOpen = useCallback((o: boolean) => {
    setOpenState(o);
    localStorage.setItem(OPEN_KEY, o ? "1" : "0");
  }, []);
  const toggle = useCallback(() => {
    setOpenState((o) => {
      localStorage.setItem(OPEN_KEY, o ? "0" : "1");
      return !o;
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  const value = useMemo(() => ({ open, setOpen, toggle }), [open, setOpen, toggle]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <AiPanel />
    </Ctx.Provider>
  );
}

function AiPanel() {
  const t = useTranslations();
  const { open, setOpen } = useAiPanel();
  const pathname = usePathname();
  const page = usePageContext();
  const suggestions = useSuggestions();
  const [width, setWidth] = useState(420);
  const [conversationId, setConversationId] = useState<string | null>(null);
  // The page the context was removed on; a new page brings its context back.
  const [contextOffOn, setContextOffOn] = useState<string | null>(null);
  const withContext = contextOffOn !== pathname;
  const setWithContext = (on: boolean) => setContextOffOn(on ? null : pathname);
  const [chatKey, setChatKey] = useState(0);
  const dragging = useRef(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const w = Number(localStorage.getItem(WIDTH_KEY));
      if (w >= 340 && w <= 760) setWidth(w);
      setConversationId(localStorage.getItem(CONV_KEY) || null);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const onConversation = useCallback((id: string) => {
    setConversationId(id);
    localStorage.setItem(CONV_KEY, id);
  }, []);

  const startDrag = (e: React.PointerEvent) => {
    dragging.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onDrag = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const w = Math.min(760, Math.max(340, window.innerWidth - e.clientX));
    setWidth(w);
  };
  const endDrag = () => {
    if (!dragging.current) return;
    dragging.current = false;
    localStorage.setItem(WIDTH_KEY, String(width));
  };

  if (!open || pathname.startsWith("/assistant")) return null;

  return (
    <aside
      aria-label={t("assistant.name")}
      className="no-print fixed inset-y-0 right-0 z-40 flex max-w-full flex-col border-l border-border bg-bg shadow-2xl duration-200 animate-in slide-in-from-right max-md:!w-full"
      style={{ width }}
    >
      <div role="separator" aria-orientation="vertical" aria-label={t("assistant.resizePanel")} onPointerDown={startDrag} onPointerMove={onDrag} onPointerUp={endDrag} className="absolute inset-y-0 -left-1 w-2 cursor-col-resize max-md:hidden" />
      <ChatView
        key={chatKey}
        className="h-full"
        source="panel"
        conversationId={conversationId}
        onConversation={onConversation}
        page={withContext ? page : null}
        quickActions={withContext ? quickActionsFor(page.route) : []}
        suggestions={suggestions}
        header={
          <div className="flex flex-col gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-accent" />
              <p className="font-display font-semibold">{t("assistant.name")}</p>
              <div className="ml-auto flex items-center">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("assistant.newChat")}
                  onClick={() => {
                    setConversationId(null);
                    localStorage.removeItem(CONV_KEY);
                    setChatKey((k) => k + 1);
                  }}
                >
                  <Plus />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={t("assistant.openFullPage")} asChild>
                  <Link href={conversationId ? `/assistant?c=${conversationId}` : "/assistant"} onClick={() => setOpen(false)}>
                    <Maximize2 />
                  </Link>
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={t("assistant.closeShortcut")} onClick={() => setOpen(false)}>
                  <X />
                </Button>
              </div>
            </div>
            {withContext ? (
              <span className="inline-flex max-w-full items-center gap-1 self-start rounded-full border border-border bg-surface-2 py-0.5 pl-2.5 pr-1 text-xs">
                <span className="truncate">{t("assistant.context", { page: page.label ?? "" })}</span>
                <button type="button" aria-label={t("assistant.removeContext")} onClick={() => setWithContext(false)} className="grid size-4 place-items-center rounded-full hover:bg-ink/10">
                  <X className="size-3" />
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setWithContext(true)} className="self-start text-xs text-muted hover:text-ink">
                {t("assistant.addContext")}
              </button>
            )}
          </div>
        }
      />
    </aside>
  );
}

export function AskAiButton() {
  const t = useTranslations();
  const { toggle } = useAiPanel();
  const pathname = usePathname();
  if (pathname.startsWith("/assistant")) return null;
  return (
    <Button variant="secondary" size="sm" onClick={toggle} aria-label={t("assistant.askShortcut")} className="max-md:size-10 max-md:px-0">
      <Sparkles className="text-accent" /> <span className="max-md:hidden">{t("assistant.askAi")}</span>
    </Button>
  );
}
