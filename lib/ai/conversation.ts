import "server-only";
import type { BetaContentBlockParam, BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { Json } from "@/lib/database.types";
import type { ClientInfo, PageContext } from "@/lib/ai/context";
import { toView } from "@/lib/ai/proposals/store";
import type { ProposalView } from "@/lib/ai/proposals/types";

/** Marks the per-message context block so the UI can hide it. */
export const CONTEXT_TAG = "<atlas_context>";

export async function loadHistory(db: ServerSupabase, conversationId: string): Promise<{ messages: BetaMessageParam[]; nextSeq: number }> {
  const { data, error } = await db.from("ai_messages").select("seq, role, content").eq("conversation_id", conversationId).order("seq");
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  return { messages: rows.map((r) => ({ role: r.role, content: r.content }) as unknown as BetaMessageParam), nextSeq: (rows.at(-1)?.seq ?? -1) + 1 };
}

/** Images are sent once and not kept: later turns see a note instead (smaller rows, lower cost). */
function storable(content: BetaMessageParam["content"]): Json {
  if (!content || typeof content === "string") return content ?? "";
  return content.map((b) => (b.type === "image" ? { type: "text", text: "[An image was attached here.]" } : b)) as unknown as Json;
}

export async function appendMessage(db: ServerSupabase, conversationId: string, seq: number, msg: BetaMessageParam) {
  const { error } = await db.from("ai_messages").insert({ conversation_id: conversationId, seq, role: msg.role, content: storable(msg.content) });
  if (error) throw new Error(error.message);
  await db.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
}

export function localToday(tz: string | null | undefined, now = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function contextBlock(a: { today: string; client: ClientInfo | null; homeTz: string | null; page: PageContext | null; updates: string | null; language?: string }): BetaContentBlockParam {
  const lines = [
    `Today: ${a.today}`,
    ...(a.language ? [`Interface language: ${a.language}`] : []),
    `Current time zone: ${a.client?.timeZone ?? "unknown"}; home time zone: ${a.homeTz ?? "not set"}`,
    a.page ? `Page: ${a.page.route}${a.page.label ? ` (${a.page.label})` : ""}; ids: ${JSON.stringify(Object.fromEntries(Object.entries(a.page).filter(([k, v]) => v && k !== "route" && k !== "label")))}` : "Page: none (the owner removed the page context)",
  ];
  if (a.updates) lines.push(`Proposal updates since your last reply:\n${a.updates}`);
  return { type: "text", text: `${CONTEXT_TAG}\n${lines.join("\n")}\n</atlas_context>` };
}

// ---------------------------------------------------------------------------
// What the client renders
// ---------------------------------------------------------------------------
export type ChatItem =
  | { kind: "user"; id: string; text: string; images: number }
  | { kind: "assistant"; id: string; text: string; tools: string[]; proposals: ProposalView[]; sources: { url: string; title: string }[] };

type Block = { type: string; text?: string; name?: string; id?: string; content?: unknown; source?: unknown };

/** Turn stored API messages into chat bubbles: hides context blocks and tool results, groups a turn's text, tools and cards. */
export async function loadChat(db: ServerSupabase, conversationId: string): Promise<ChatItem[]> {
  const [{ data: msgs }, { data: props }] = await Promise.all([
    db.from("ai_messages").select("id, seq, role, content").eq("conversation_id", conversationId).order("seq"),
    db.from("ai_proposals").select("*").eq("conversation_id", conversationId),
  ]);
  const byTool = new Map((props ?? []).map((p) => [p.tool_use_id, toView(p)]));
  const items: ChatItem[] = [];
  let current: Extract<ChatItem, { kind: "assistant" }> | null = null;
  for (const m of msgs ?? []) {
    const blocks: Block[] = typeof m.content === "string" ? [{ type: "text", text: m.content }] : ((m.content as unknown as Block[]) ?? []);
    if (m.role === "user") {
      const texts = blocks.filter((b) => b.type === "text" && !b.text?.startsWith(CONTEXT_TAG) && !b.text?.startsWith("[An image"));
      const images = blocks.filter((b) => b.type === "image" || b.text?.startsWith("[An image")).length;
      if (!texts.length && !images) continue; // tool results only
      current = null;
      items.push({ kind: "user", id: m.id, text: texts.map((b) => b.text).join("\n"), images });
      continue;
    }
    if (!current) {
      current = { kind: "assistant", id: m.id, text: "", tools: [], proposals: [], sources: [] };
      items.push(current);
    }
    for (const b of blocks) {
      if (b.type === "text" && b.text) current.text += (current.text && !current.text.endsWith("\n") ? "\n\n" : "") + b.text;
      if ((b.type === "tool_use" || b.type === "server_tool_use") && b.name) {
        current.tools.push(b.name);
        const p = b.id ? byTool.get(b.id) : undefined;
        if (p) current.proposals.push(p);
      }
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
        for (const r of b.content as { url?: string; title?: string }[]) if (r.url) current.sources.push({ url: r.url, title: r.title ?? r.url });
      }
    }
  }
  return items;
}
