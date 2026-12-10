import { NextResponse } from "next/server";
import { apiError, apiUser } from "@/lib/server/api";
import { loadSosPrivate } from "@/lib/server/sos-private";

/**
 * GET /api/sos/private: insurance and the medical card, only while the PIN vault is open.
 * Never cached by the browser or the service worker; the offline copy is sealed with the offline passphrase.
 */
export async function GET() {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  try {
    return NextResponse.json(await loadSosPrivate(auth.supabase), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiError(e, 500);
  }
}
