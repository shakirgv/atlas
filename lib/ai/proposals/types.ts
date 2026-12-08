/** Proposal shapes, shared by the server (tools, apply) and the client (action cards). */

export type StopFields = { title: string; type: "activity" | "food" | "transport" | "stay" | "free"; start_time?: string | null; end_time?: string | null; place_id?: string | null; notes?: string | null };

/** One step an Apply runs, through an existing server action. Every step has an inverse for Undo. */
export type ExecOp =
  | { fn: "addStop"; dayId: string; stop: StopFields }
  | { fn: "updateStop"; id: string; patch: Partial<StopFields> }
  | { fn: "moveStop"; id: string; dayId: string; orderIndex?: number }
  | { fn: "deleteStop"; id: string }
  | { fn: "createPlace"; place: { name: string; city_id: string; category: string; status: string; lat?: number | null; lng?: number | null; address?: string | null; notes?: string | null; opening_hours?: string | null; cost_estimate?: number | null; cost_currency?: string | null; url?: string | null } }
  | { fn: "deletePlace"; id: string }
  | { fn: "createExpense"; expense: { trip_id: string; trip_country_id?: string | null; city_id?: string | null; date: string; title?: string | null; category: string; kind: "planned" | "actual"; amount: number; currency: string; fx_rate: number; notes?: string | null; payment_method?: "card" | "cash" | "other" } }
  | { fn: "updateExpenseAmount"; id: string; amount: number }
  | { fn: "restoreExpense"; id: string; row: Record<string, unknown> }
  | { fn: "deleteExpense"; id: string }
  | { fn: "addPacking"; tripId: string; items: { label: string; category: string }[] }
  | { fn: "deletePacking"; ids: string[] }
  | { fn: "addPhrases"; language: string; phrases: { english: string; local_text: string; transliteration: string | null; category: string; notes: string | null }[] }
  | { fn: "deletePhrases"; ids: string[] };

/** A line of the card's readable diff. `op` index ties it to the ops it controls (partial apply). */
export type DiffRow = {
  change: "add" | "update" | "remove" | "move";
  label: string;
  before?: string | null;
  after?: string | null;
  href?: string | null;
};

export type ProposalKind =
  | "itinerary_changes"
  | "add_places"
  | "add_expenses"
  | "update_estimates"
  | "packing_items"
  | "booking_draft"
  | "memory_draft"
  | "trip_draft"
  | "add_phrases";

/** What the data version is computed over: the rows the proposal reads or changes. */
export type VersionKeys = { days?: string[]; cities?: string[]; expenses?: string[]; packingTrip?: string; phrasesLanguage?: string };

export type ProposalPayload = {
  /** One group of ops per diff row, so a row can be unticked. Drafts have none. */
  rows: (DiffRow & { ops: ExecOp[] })[];
  warnings: string[];
  versionKeys: VersionKeys;
  /** Prefill for Edit (opens the existing dialog/editor). */
  edit?: EditTarget | null;
};

export type EditTarget =
  | { kind: "itinerary"; tripCountryId: string; dayId?: string | null }
  | { kind: "places"; cityId: string }
  | { kind: "expense"; tripCountryId?: string | null; preset: { kind?: "planned" | "actual"; category?: string; cityId?: string | null; amount?: number; currency?: string; title?: string; date?: string } }
  | { kind: "packing" }
  | { kind: "booking"; draft: Record<string, unknown> }
  | { kind: "memory"; draft: { tripId?: string | null; tripCountryId?: string | null; cityId?: string | null; date?: string | null; title?: string | null; body: string } }
  | { kind: "trip"; draft: { title: string; description?: string | null; start_date?: string | null; end_date?: string | null; status?: string; countries?: string[]; cities?: string[] } };

export type ProposalDraft = { kind: ProposalKind; title: string; payload: ProposalPayload };

export type ProposalStatus = "pending" | "applied" | "discarded" | "edited" | "expired" | "undone";

/** What the client renders. */
export type ProposalView = {
  id: string;
  kind: ProposalKind;
  title: string;
  status: ProposalStatus;
  rows: DiffRow[];
  warnings: string[];
  edit: EditTarget | null;
  applyable: boolean;
  appliedAt: string | null;
  links: { label: string; href: string }[];
};

export const UNDO_WINDOW_MS = 30_000;
