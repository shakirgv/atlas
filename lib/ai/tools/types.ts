import type { z } from "zod";
import type { ServerSupabase } from "@/lib/supabase/server";
import type { ClientInfo, PageContext } from "@/lib/ai/context";
import type { ClimateMonth, ForecastDay } from "@/lib/climate";
import type { FxRates } from "@/lib/money";
import type { Settings } from "@/lib/types";
import type { ProposalDraft } from "@/lib/ai/proposals/types";

/** Outside services, injected so handlers stay testable without network or server-only imports. */
export type ToolServices = {
  getForecast: (lat: number, lng: number) => Promise<ForecastDay[] | null>;
  getClimate: (lat: number, lng: number) => Promise<ClimateMonth[] | null>;
  getRates: (base: string) => Promise<FxRates | null>;
};

export type ToolCtx = {
  db: ServerSupabase;
  settings: Settings | null;
  page: PageContext | null;
  client: ClientInfo | null;
  services: ToolServices;
  /** "YYYY-MM-DD" in the user's current time zone. */
  today: string;
};

export type ReadResult = { kind: "read"; data: unknown };
export type WriteResult = { kind: "proposal"; draft: ProposalDraft };

export type ToolDef<S extends z.ZodType = z.ZodType> = {
  name: string;
  description: string;
  input: S;
  kind: "read" | "write";
  handler: (input: z.output<S>, ctx: ToolCtx) => Promise<ReadResult | WriteResult>;
};

export function defineTool<S extends z.ZodType>(t: ToolDef<S>): ToolDef<S> {
  return t;
}

export function read(data: unknown): ReadResult {
  return { kind: "read", data };
}
