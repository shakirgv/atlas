"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, ChevronDown, Copy, KeyRound, Loader2, RefreshCw, Sparkles, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { aiStatus, type AiStatus } from "@/actions/ai";
import type { PageContext } from "@/lib/ai/context";
import { Button } from "@/components/ui/button";
import { AiMarkdown, SourceLinks } from "./ai-markdown";
import { ActionCard } from "./action-card";
import { Composer } from "./composer";
import { useChat, type AssistantItem } from "./use-chat";
import { Emoji } from "@/components/common/emoji";

const TOOL_LABELS: Record<string, string> = { web_search: "web search" };

export function ChatView({
  conversationId,
  onConversation,
  source,
  page,
  quickActions = [],
  suggestions = [],
  className,
  header,
}: {
  conversationId: string | null;
  onConversation?: (id: string, title?: string) => void;
  source: "page" | "panel";
  page: PageContext | null;
  quickActions?: string[];
  suggestions?: string[];
  className?: string;
  header?: React.ReactNode;
}) {
  const t = useTranslations();
  const chat = useChat({ conversationId, source, page, onConversation });
  const [status, setStatus] = useState<AiStatus | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void aiStatus().then((r) => r.ok && setStatus(r.data));
  }, [chat.error?.code]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [chat.items]);

  const budgetState = chat.budget?.state ?? status?.budget?.state;
  const ratio = chat.budget?.ratio ?? status?.budget?.ratio ?? null;
  const blocked = status && (!status.keyConfigured || status.migrationNeeded || status.budget?.state === "unset" || status.budget?.state === "blocked");
  const err = chat.error;
  const lastAssistant = chat.items.findLastIndex((i) => i.kind === "assistant");

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {header}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {chat.loading && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" /> {t("common.loading")}</p>}
        {!chat.loading && !chat.items.length && (
          <div className="flex flex-col items-start gap-3 py-6">
            <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent"><Sparkles className="size-5" /></span>
            <div>
              <p className="font-display text-lg font-semibold">{t("assistant.name")}</p>
              <p className="text-sm text-muted">{t("assistant.intro")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[...quickActions, ...suggestions].map((s) => (
                <button key={s} type="button" disabled={Boolean(blocked) || chat.busy} onClick={() => chat.send(s)} className="rounded-full border border-border bg-surface px-3 py-1.5 text-start text-[13px] hover:border-accent disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-4">
          {chat.items.map((item, idx) =>
            item.kind === "user" ? (
              <div key={item.id} className="ms-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-3.5 py-2 text-[14.5px] text-bg">
                {item.text}
                {item.images > 0 && <span className="mt-1 block text-xs opacity-70"><Emoji emoji="📎" /> {tr("assistant.images", { count: item.images })}</span>}
              </div>
            ) : (
              <AssistantBubble key={item.id} item={item} isLast={idx === lastAssistant} busy={chat.busy} onRegenerate={chat.regenerate} onProposal={chat.updateProposal} />
            ),
          )}
        </div>
        <div ref={endRef} />
      </div>

      <div className="flex flex-col gap-2 border-t border-border px-3 pb-3 pt-2">
        <StatusBanner status={status} error={err} budgetState={budgetState} ratio={ratio} />
        {chat.items.length > 0 && quickActions.length > 0 && !chat.busy && !blocked && (
          <div className="flex flex-wrap gap-1.5">
            {quickActions.map((s) => (
              <button key={s} type="button" onClick={() => chat.send(s)} className="rounded-full border border-border px-2.5 py-1 text-xs hover:border-accent">
                {s}
              </button>
            ))}
          </div>
        )}
        <Composer busy={chat.busy} disabled={Boolean(blocked)} onSend={chat.send} onStop={chat.stop} autoFocus={source === "panel"} />
      </div>
    </div>
  );
}

function AssistantBubble({ item, isLast, busy, onRegenerate, onProposal }: { item: AssistantItem; isLast: boolean; busy: boolean; onRegenerate: () => void; onProposal: Parameters<typeof ActionCard>[0]["onChange"] }) {
  const tx = useTranslations();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const tools = item.tools.map((t) => TOOL_LABELS[t] ?? t);
  return (
    <div className="flex max-w-full flex-col">
      {tools.length > 0 && (
        <button type="button" onClick={() => setOpen((o) => !o)} className="mb-1 flex items-center gap-1.5 self-start text-xs text-muted hover:text-ink">
          {item.streaming ? <Loader2 className="size-3 animate-spin" /> : <Wrench className="size-3" />}
          {tr("assistant.using", { tools: open ? tools.join(", ") : `${tools.at(-1)}${tools.length > 1 ? ` +${tools.length - 1}` : ""}` })}
          <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} />
        </button>
      )}
      {item.streaming && !item.text && !item.proposals.length && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="size-3.5 animate-spin" /> {tx("assistant.thinking")}</p>}
      {item.text && <AiMarkdown>{item.text}</AiMarkdown>}
      {item.proposals.map((p) => (
        <ActionCard key={p.id} proposal={p} onChange={onProposal} />
      ))}
      <SourceLinks sources={item.sources} />
      {!item.streaming && item.text && (
        <div className="mt-1 flex gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={tx("common.copy")}
            onClick={() => {
              void navigator.clipboard.writeText(item.text);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
          {isLast && (
            <Button size="icon-sm" variant="ghost" aria-label={tx("assistant.regenerate")} onClick={onRegenerate} disabled={busy}>
              <RefreshCw />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function StatusBanner({ status, error, budgetState, ratio }: { status: AiStatus | null; error: { code: string; message: string } | null; budgetState?: string; ratio: number | null }) {
  const t = useTranslations();
  const link = (chunks: React.ReactNode) => (
    <Link href="/settings/services#ai" className="font-medium text-accent">
      {chunks}
    </Link>
  );
  if (status && !status.keyConfigured)
    return <Banner icon={KeyRound} tone="danger">{t.rich("assistant.chatView.aiKeyMissingAddAnthropic", { link })}</Banner>;
  if (status?.migrationNeeded) return <Banner icon={AlertTriangle} tone="danger">{t("assistant.sqlStep", { file: "supabase/migrations/009_ai.sql" })}</Banner>;
  if (status?.budget?.state === "unset" || error?.code === "unset") return <Banner icon={AlertTriangle} tone="info">{t.rich("assistant.chatView.setMonthlyAiLimitStart", { link })}</Banner>;
  if (status?.budget?.state === "blocked" || error?.code === "limit")
    return <Banner icon={AlertTriangle} tone="danger">{t.rich("assistant.paused", { reason: (error?.code === "limit" ? error.message : status?.budget?.reason) ?? "", link })}</Banner>;
  if (error) return <Banner icon={AlertTriangle} tone="danger">{error.message}</Banner>;
  if (budgetState === "warn") return <Banner icon={AlertTriangle} tone="info">{tr("assistant.usedLimit", { percent: ratio != null ? Math.round(ratio * 100) : 80 })}</Banner>;
  return null;
}

function Banner({ icon: Icon, tone, children }: { icon: typeof AlertTriangle; tone: "info" | "danger"; children: React.ReactNode }) {
  return (
    <div role="status" className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-[13px]", tone === "danger" ? "bg-danger-soft" : "bg-accent-soft")}>
      <Icon className={cn("mt-0.5 size-3.5 shrink-0", tone === "danger" ? "text-danger" : "text-accent")} />
      <p>{children}</p>
    </div>
  );
}
