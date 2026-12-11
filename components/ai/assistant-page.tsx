"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, MoreHorizontal, PanelRight, Pencil, Pin, PinOff, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { deleteConversation, listConversations, updateConversation, type ConversationSummary } from "@/actions/ai";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ui/confirm";
import { ChatView } from "./chat-view";
import { usePageContext, useSuggestions } from "./page-context";

export function AssistantPage({ initialId }: { initialId: string | null }) {
  const tx = useTranslations();
  const router = useRouter();
  const confirm = useConfirm();
  const page = usePageContext();
  const suggestions = useSuggestions();
  const [list, setList] = useState<ConversationSummary[]>([]);
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string | null>(initialId);
  const [chatKey, setChatKey] = useState(0);
  const [renaming, setRenaming] = useState<string | null>(null);

  const refresh = useCallback(async (q = query) => {
    const r = await listConversations(q || undefined);
    if (r.ok) setList(r.data);
  }, [query]);

  useEffect(() => {
    const t = setTimeout(() => void refresh(query), 200);
    return () => clearTimeout(t);
  }, [query, refresh]);

  const select = (id: string | null) => {
    setActiveId(id);
    setChatKey((k) => k + 1);
    router.replace(id ? `/assistant?c=${id}` : "/assistant", { scroll: false });
  };

  const onConversation = useCallback(
    (id: string, title?: string) => {
      setActiveId(id);
      window.history.replaceState(null, "", `/assistant?c=${id}`);
      if (title) setList((l) => l.map((c) => (c.id === id ? { ...c, title } : c)));
      void refresh();
    },
    [refresh],
  );

  return (
    <div className="grid h-[calc(100dvh-9rem)] min-h-[480px] grid-cols-1 overflow-hidden rounded-2xl border border-border bg-surface md:grid-cols-[280px_1fr]">
      <aside className="flex min-h-0 flex-col border-border max-md:hidden md:border-e">
        <div className="flex flex-col gap-2 p-3">
          <Button onClick={() => select(null)} className="w-full">
            <Plus /> {tx("assistant.newChat")}
          </Button>
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx("assistant.searchChats")} className="h-9 ps-8" aria-label={tx("assistant.searchChats")} />
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {list.map((c) => (
            <li key={c.id} className={cn("group flex items-center gap-1 rounded-lg pe-1", c.id === activeId ? "bg-accent-soft" : "hover:bg-surface-2")}>
              {renaming === c.id ? (
                <form
                  className="flex-1 p-1"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const title = String(new FormData(e.currentTarget).get("title") ?? "").trim();
                    setRenaming(null);
                    if (!title) return;
                    const r = await updateConversation(c.id, { title });
                    if (!r.ok) toast.error(r.error);
                    void refresh();
                  }}
                >
                  <Input name="title" defaultValue={c.title ?? ""} autoFocus onBlur={(e) => e.currentTarget.form?.requestSubmit()} className="h-8" aria-label={tx("assistant.chatTitle")} />
                </form>
              ) : (
                <button type="button" onClick={() => select(c.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-start text-sm">
                  {c.pinned ? <Pin className="size-3.5 shrink-0 text-accent" /> : c.source === "panel" ? <PanelRight className="size-3.5 shrink-0 text-muted" /> : <MessageSquare className="size-3.5 shrink-0 text-muted" />}
                  <span className="truncate">{c.title ?? tx("assistant.newChat")}</span>
                </button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon-sm" variant="ghost" aria-label={tx("assistant.chatOptions")} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onSelect={async () => (await updateConversation(c.id, { pinned: !c.pinned }), void refresh())}>
                    {c.pinned ? <PinOff /> : <Pin />} {c.pinned ? tx("assistant.unpin") : tx("assistant.pin")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setRenaming(c.id)}>
                    <Pencil /> {tx("assistant.rename")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    destructive
                    onSelect={async () => {
                      if (!(await confirm({ title: tx("assistant.deleteChatTitle"), description: tx("assistant.deleteChatBody"), confirmLabel: tx("common.delete") }))) return;
                      const r = await deleteConversation(c.id);
                      if (!r.ok) return void toast.error(r.error);
                      if (c.id === activeId) select(null);
                      void refresh();
                    }}
                  >
                    <Trash2 /> {tx("common.delete")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
          {!list.length && <li className="px-3 py-6 text-center text-sm text-muted">{query ? tx("assistant.noChatsMatch") : tx("assistant.noChats")}</li>}
        </ul>
      </aside>
      <ChatView key={chatKey} className="h-full min-h-0" source="page" conversationId={activeId} onConversation={onConversation} page={page} suggestions={suggestions} />
    </div>
  );
}
