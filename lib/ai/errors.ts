import { tr } from "@/lib/i18n";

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

/** Read when an error is made, so each one is in the language of the request that hit it. */
export const AI_MESSAGES = {
  get no_key() { return tr("errors.ai.noKey"); },
  get busy() { return tr("errors.ai.busy"); },
  get timeout() { return tr("errors.ai.timeout"); },
  get disabled() { return tr("errors.ai.disabled"); },
  get migration() { return tr("errors.ai.migration", { file: "supabase/migrations/009_ai.sql" }); },
  get failed() { return tr("assistant.requestFailed"); },
};
