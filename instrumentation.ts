/**
 * Runs once when a server instance starts. Registers an English translator as the server-side fallback for
 * `tr` (lib/i18n), so helpers used by API routes, cron jobs and server actions never show raw message keys
 * when no request config has set the request's own translator. It lives on globalThis because route
 * bundles don't share module state with this file.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ createTranslator }, en] = await Promise.all([import("next-intl"), import("./messages/en.json")]);
  (globalThis as { __atlasFallbackTr?: unknown }).__atlasFallbackTr = createTranslator({ locale: "en", messages: en.default });
  // Each server action and API request keeps its own translator here (see bindRequestTranslator in i18n/locale).
  const { AsyncLocalStorage } = await import("node:async_hooks");
  (globalThis as { __atlasTrStore?: unknown }).__atlasTrStore = new AsyncLocalStorage();
}
