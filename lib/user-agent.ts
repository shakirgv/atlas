import { tr } from "@/lib/i18n";
/** "Chrome on Windows", "Safari on iPhone": a short device label from a user agent. Pure, for tests. */
export function deviceLabel(ua: string | null | undefined): string {
  if (!ua) return tr("settings.sessions.unknownDevice");
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /SamsungBrowser/.test(ua)
          ? "Samsung Internet"
          : /Chrome\/|CriOS/.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : null;
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : null;
  if (browser && os) return tr("settings.sessions.deviceOn", { browser, system: os });
  return browser ?? os ?? tr("settings.sessions.unknownDevice");
}

/** The session id inside a Supabase access token, without checking the signature (the server already did). */
export function sessionIdOf(accessToken: string | null | undefined): string | null {
  if (!accessToken) return null;
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return null;
    const json = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { session_id?: string };
    return typeof json.session_id === "string" ? json.session_id : null;
  } catch {
    return null;
  }
}
