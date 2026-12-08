import { z } from "zod";
import type { BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { scrub } from "@/lib/ai/sanitize";
import { readTools } from "./read";
import { writeTools } from "./write";
import type { ReadResult, ToolCtx, ToolDef, WriteResult } from "./types";

/** Every tool the assistant has, in a fixed order (a stable order keeps the prompt cache warm). */
export const TOOLS: ToolDef[] = [...readTools, ...writeTools] as unknown as ToolDef[];

export const MAX_TOOL_ITERATIONS = 8;

export function toolByName(name: string) {
  return TOOLS.find((t) => t.name === name);
}

/** The tool definitions sent to the API. Web search is Anthropic's server-side tool, added only when enabled. */
export function apiTools(opts: { webSearch: boolean }): BetaToolUnion[] {
  const custom = TOOLS.map((t): BetaToolUnion => {
    const { $schema: _s, ...schema } = z.toJSONSchema(t.input, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
    return { name: t.name, description: t.description, input_schema: schema as { type: "object" }, eager_input_streaming: true };
  });
  return opts.webSearch ? [...custom, { type: "web_search_20260318", name: "web_search", max_uses: 5 }] : custom;
}

export type ToolRun = { ok: true; result: ReadResult | WriteResult } | { ok: false; error: string };

/**
 * Validate and run one tool call. Input comes from the model (and streams eagerly), so it is checked
 * against the tool's schema here; output is scrubbed of sensitive fields before it goes back.
 */
export async function runTool(name: string, input: unknown, ctx: ToolCtx): Promise<ToolRun> {
  const tool = toolByName(name);
  if (!tool) return { ok: false, error: `Unknown tool ${name}` };
  const parsed = tool.input.safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` };
  try {
    const result = await tool.handler(parsed.data, ctx);
    return { ok: true, result: result.kind === "read" ? { kind: "read", data: scrub(result.data) } : result };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Tool failed" };
  }
}
