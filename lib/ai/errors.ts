export type AiErrorCode = "no_key" | "limit" | "unset" | "disabled" | "busy" | "timeout" | "invalid_output" | "migration" | "failed";

/** An error whose message is safe to show as-is. */
export class AiError extends Error {
  constructor(
    public code: AiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const AI_MESSAGES = {
  no_key: "AI key missing. Add ANTHROPIC_API_KEY in Vercel and redeploy.",
  busy: "AI is busy, try again.",
  timeout: "AI took too long to answer, try again.",
  disabled: "This AI feature is turned off in Settings → AI.",
  migration: "AI needs one more SQL step: run supabase/migrations/009_ai.sql in the Supabase SQL editor, then try again.",
  failed: "AI request failed, try again.",
} as const;
