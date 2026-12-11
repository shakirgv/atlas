import "server-only";
import { tr } from "@/lib/i18n";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/config";
import { bindRequestTranslator } from "@/i18n/locale";

/** Route handler guard: verified user or a 401 response. */
export async function apiUser() {
  // Before the first await, so this request's messages are in the user's language (see bindRequestTranslator).
  const text = bindRequestTranslator();
  if (!isSupabaseConfigured) {
    await text;
    return { error: NextResponse.json({ error: tr("errors.notConfigured") }, { status: 503 }) } as const;
  }
  const supabase = await createClient();
  const [{ data }] = await Promise.all([supabase.auth.getUser(), text]);
  if (!data.user) return { error: NextResponse.json({ error: tr("errors.unauthorized") }, { status: 401 }) } as const;
  return { supabase, user: data.user } as const;
}

export function apiError(e: unknown, status = 400) {
  if (e instanceof ZodError) return NextResponse.json({ error: e.issues[0]?.message ?? tr("errors.invalidInput") }, { status });
  return NextResponse.json({ error: e instanceof Error ? e.message : tr("errors.requestFailed") }, { status });
}
