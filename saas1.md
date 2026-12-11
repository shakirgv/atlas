# SaaS 1: the plan, and what this session did

## The prompt

You are working on Atlas, a travel planning web app (Next.js App Router, Supabase Postgres + Auth + Storage, deployed on Vercel, i18n with next-intl). Today it is a private single-account app for its owner. This task turns it into a multi-user SaaS that anyone can sign up for, with Free and Pro plans, strict data isolation, end-to-end encrypted documents, billing, admin tools, and public marketing pages.

URL STRATEGY (already decided in docs/i18n.md; don't change it)
- App pages (behind login), auth pages (signup, login, forgot-password, verify-email, onboarding), account/settings, share pages (/share, /s) and SOS/emergency pages have NO locale prefix. Their language comes from: the user's saved locale in the profile → the NEXT_LOCALE cookie → Accept-Language → en. Share and emergency pages use the viewer's language, never the owner's.
- Only public marketing pages (landing, pricing, features, about, legal, contact, later the blog) live under app/(marketing)/[locale]/ (/en, /az, /ru, /tr), with localized title/description, hreflang alternates (all locales + x-default) via the shared helper, and one sitemap entry per locale.
- "/" : a logged-in user gets the app (dashboard); a logged-out visitor is redirected to /{locale} (cookie → Accept-Language → en).
- The proxy never redirects app or auth pages to a prefixed URL.

Before changing anything, read the whole codebase and write docs/saas-audit.md listing: every table and storage bucket and how rows are tied to the owner today; every place that assumes a single account (hard-coded user ids, "owner" checks, disabled sign-ups, Baku/AZN/Azerbaijan defaults, the display name, sample data, global settings rows); every server route/action and how it authorizes; every third-party API key in use and its per-request cost/limits; and the cron jobs/background jobs. Work from that audit.

NON-NEGOTIABLE RULES
- Data isolation: every user-owned row has user_id (uuid, FK to auth.users, NOT NULL, indexed). Row Level Security is ENABLED on every table with explicit policies (select/insert/update/delete only where user_id = auth.uid()). Storage buckets get per-user path prefixes ({user_id}/...) with matching storage policies. Server code using the service role key must always filter by the session user's id; keep service-role usage to a small, reviewed module.
- Automated isolation tests: for EVERY table and bucket, a test with two users proving user B can't read, update or delete user A's data through the client, server actions, API routes, share links or storage URLs. The build fails if a table has RLS disabled (add a check script).
- Shared reference data (country/city covers from enrichment, airports, UNESCO, holiday cache, weather cache, exchange rates, routing cache) lives in global read-only tables (readable by all signed-in users, writable only by server jobs). Never store user data there.
- Secrets stay server-side. No API key, service key or token ever reaches the client.
- Follow the URL strategy above: no locale prefix outside app/(marketing)/[locale]/.
- All code, comments and identifiers in English. All new UI text goes through next-intl (en.json keys only; leave az/ru/tr empty for me to translate).

PHASE 1: Multi-tenant foundation
1. Migrations: add user_id to all user-owned tables, backfill every existing row with the owner's user id (my current account), then set NOT NULL + FK + indexes. Turn per-app settings rows into per-user settings (a profiles table: display name, home city + time zone, base currency, passport country, locale, format settings, onboarding state, plan fields).
2. Enable RLS + policies everywhere. Write the RLS check script and the isolation test suite (they must pass before moving on).
3. Remove the single-account assumptions found in the audit: owner checks become "current user", defaults (Baku, AZN, Azerbaijan) come from the user's profile, and greetings use the profile display name.
4. Move every background job (enrichment, holidays, calendar sync, notifications, reminders) to per-user processing with fair scheduling and per-user limits. Shared enrichment results go to the global tables, so all users benefit from them and API calls aren't repeated.

PHASE 2: Auth and onboarding
5. Supabase Auth: email + password with email verification, Google sign-in, password reset, and magic link (optional toggle). Keep the existing TOTP 2FA and recovery codes, moved to Supabase MFA if possible (otherwise keep the current implementation, scoped per user). Add Cloudflare Turnstile on sign-up, login and password reset, and rate limits on all auth endpoints.
6. Sign-up is open. Add localized auth pages WITHOUT a locale prefix: /signup, /login, /forgot-password, /verify-email. Their language follows the cookie → Accept-Language → en, with the small language switcher at the bottom (cookie only). Links from marketing pages (e.g. "Sign up" on /az/pricing) set the NEXT_LOCALE cookie to that page's locale before opening the auth page. On sign-up and first login, copy the cookie locale into the profile if none is saved yet.
7. Onboarding wizard after the first login (skippable steps, resumable): language (saved to the profile and the cookie), home city (time zone auto), base currency, passport country, units/formats, "create your first trip" (country + dates), or "explore a demo trip" (a sample trip tagged Sample, removable in one click), plus a short tour of the main sections.
8. Account page: change email/password, connected sign-in methods, active sessions (existing), data export (full ZIP from the existing backup feature), and delete account (password/re-auth + TOTP if enabled; deletes all rows and files, cancels the subscription, revokes share links and the Google Calendar token; a 7-day grace period with cancel, then a hard delete; a confirmation email).

PHASE 3: Plans, entitlements and quotas
9. Plans (in one config file, so I can change them):
   - Free: 2 active trips (dream and completed trips don't count), 500 MB storage, 3 active share links, AI disabled except 10 trial AI requests per month, no video export, no Google Calendar sync, no offline encrypted documents.
   - Pro: $5/month or $48/year. Unlimited trips, 20 GB storage, unlimited share links, video export, Google Calendar sync, offline encrypted documents, and AI with a monthly cost cap of $1.50 of API spend per user, shown to the user as "AI credits" (e.g. 1,500 credits = $1.50). No raw dollar API costs in the UI.
   - Trial: 14 days of Pro for every new account, no card required. Show the days left in the UI. When it ends, the account becomes Free.
10. Entitlements module (server-side, one place): can(user, feature) and quota(user, resource) with the current usage. Every protected action checks it on the server (the UI also hides/disables, but the server is the authority). Quotas: trips, storage bytes (track per upload/delete), share links, AI credits (reuse ai_usage, now per user), and exports.
11. Downgrade behaviour (Pro → Free): never delete data. Over-limit items become read-only (e.g. the 3rd+ active trips can be viewed but not edited until upgrade or archive), uploads are blocked when over storage, and the Pro-only features stop with a clear upgrade prompt. Calendar sync pauses, and offline documents stay readable on the device.
12. Upgrade prompts: a consistent, non-annoying paywall component ("This is a Pro feature" + benefits + Upgrade), and usage meters in Settings → Plan & usage (trips, storage, AI credits with a reset date, share links).

PHASE 4: Billing
13. A provider-agnostic billing layer (lib/billing: createCheckout, createPortalSession, handleWebhook, mapping to subscriptions table: user_id, provider, customer id, subscription id, plan, interval, status, current period end, cancel at period end, trial end).
14. First adapter: Paddle Billing (merchant of record, which handles tax/VAT), with env-configured price ids for Pro monthly/yearly. Add a second, inactive adapter skeleton for Stripe, so switching later is easy. I still have to confirm which provider accepts my business, so keep both behind config.
15. Webhooks: signature verification, idempotency (store the event ids), handling created/updated/canceled/past_due/payment failed events, a grace period for failed payments (7 days, with banner and email), and a nightly sync job comparing provider state vs. the database.
16. UI: the pricing page (step 21) → checkout. Settings → Plan & usage: current plan, renewal date, switch monthly/yearly, cancel/resume, invoices (the provider portal link), and localized prices displayed from the provider when possible.

PHASE 5: End-to-end encrypted documents
17. Documents (passports, IDs, visas, tickets) become end-to-end encrypted, so even the app owner can't read them:
    - On the first document upload, the user creates a "vault passphrase" (separate from the account password, min 10 chars, strength meter). Derive a key-encryption key with PBKDF2-SHA256 (≥ 600,000 iterations) or Argon2id (WASM), plus a random salt. Generate a random data key per user, wrapped with the KEK. Store only the wrapped key + salt + params on the server.
    - Files are encrypted in the browser with AES-GCM (a random IV per file) before upload. Document metadata that the app needs for features (type, expiry date, trip links) stays unencrypted. Numbers/names that are sensitive (reference no.) are encrypted client-side too.
    - Viewing decrypts in the browser after vault unlock (the existing PIN becomes the quick-unlock that caches the data key in memory for the session; the passphrase is needed on new devices).
    - Recovery: at setup, generate a one-time recovery key (shown once, download/print). Without the passphrase or the recovery key, documents can't be recovered; explain this clearly.
    - The server-side features that read document content (MRZ OCR is already client-side; nothing else may read files) stay client-side. The emergency access links decrypt in the visitor's browser with the access code (derive a separate wrapping key from the code for those selected files only).
    - Migration for my existing documents: on my next unlock, re-encrypt and re-upload them client-side, then delete the plaintext originals; show the progress.

PHASE 6: Third-party APIs at scale
18. Per-user and global rate limits (Upstash Redis or a Postgres-based limiter) for TomTom (search/routing/maps), Unsplash, Wikipedia/Commons, Foursquare, Open-Meteo, Nager.Date, Ticketmaster and Claude. Caches are shared across users (global tables) to cut calls. Show friendly "try again later" messages when limits hit.
19. Write docs/saas-launch-checklist.md with the external steps I must do (I'll do them by hand): Vercel Pro plan (Hobby isn't for commercial use), the Supabase paid plan with point-in-time recovery backups, the TomTom commercial plan/terms, Unsplash production approval (attribution + hotlinking rules), Google OAuth app verification for the Calendar scope (needed for public users), Paddle account approval and price ids, Resend domain verification (SPF/DKIM/DMARC), Turnstile keys, Sentry project, and the legal texts reviewed by a lawyer.

PHASE 7: Product surface
20. Transactional emails (Resend, React Email templates, localized via the recipient's saved locale): verify email, password reset, welcome, trial ending (3 days before), payment failed, subscription changed, account deletion scheduled/completed, new sign-in from a new device, emergency link created, and the existing reminders (if the user opts in to email; default: in-app only). Links in emails point to unprefixed app/auth URLs (e.g. /verify-email, /settings/plan); only links to marketing pages carry the recipient's locale (e.g. /az/pricing).
21. Public pages under app/(marketing)/[locale]/ (localized, SEO meta, hreflang via the shared helper, OG images, one sitemap entry per locale): landing (/[locale], e.g. /en), pricing, features, about, privacy policy, terms of service, cookie policy, and contact/support. "/" shows the app for logged-in users and redirects logged-out visitors to /{locale}. The landing uses real product screenshots/mockups (no fake reviews or testimonials) and the same design tokens. The legal pages are templates clearly marked "DRAFT: needs legal review", with the data processing facts filled in from the codebase (what data, where stored (Supabase region), which sub-processors: Supabase, Vercel, Anthropic, Paddle, Resend, TomTom, Sentry…).
22. Cookie/analytics: privacy-friendly analytics (Plausible or Vercel Analytics, without personal data), with a consent banner only if any non-essential cookies are used.
23. Support: an in-app "Help & feedback" form (stores tickets in a table + emails me), and a status page link.

PHASE 8: Admin and operations
24. Admin role (app_metadata.role = 'admin', set manually for my account), with /admin routes (no locale prefix) protected server-side:
    - users list (email, signup date, plan, trial/subscription status, last active, storage used, AI credits used), with search;
    - plan overrides (gift Pro, extend trial), with a reason that is logged;
    - usage and costs dashboard: AI spend per day/model/feature, API calls per provider vs. limits, storage totals, MRR/active subscriptions from the subscriptions table;
    - feature flags (global and per user);
    - support tickets;
    - an audit log of all admin actions.
    - Admins can NEVER see users' trips, memories, documents or notes content: only aggregate/metadata. No impersonation feature.
25. Observability: Sentry (client + server, PII scrubbing, no request bodies), structured logs without personal content, uptime checks, and alerts on webhook failures, job failures and AI spend spikes.
26. Abuse protection: upload type/size validation (magic-byte check), image re-encoding, limits on share link creation, signup velocity checks, and disposable-email blocking (optional flag).

PHASE 9: Testing and launch prep
27. Tests: the isolation suite (all tables + storage), entitlements and quotas, downgrade read-only behaviour, webhook handling (signature + idempotency + state transitions), E2E document encryption round trip + recovery key, account deletion, and onboarding. Plus a Playwright happy path: /en landing → sign up → verify → onboarding → create a trip → hit the Free limit → upgrade (sandbox) → Pro features unlocked.
28. A seed script for a local/staging environment with 3 test users on different plans, and a staging environment on Vercel connected to a separate Supabase project and the Paddle sandbox.

Work in the phases above, in order. Run the build/typecheck and all tests after each phase, and don't start the next phase while the isolation tests fail. Commit per phase. At the end, give me: a short summary per phase, the list of env vars (with what each is for), the migration notes for my existing data, and the remaining manual steps from docs/saas-launch-checklist.md.

---

## Done in this session (2026-12-12)

This session did only one part of the plan: **the landing page** (part of step 21). Phases 1–9 are not started.

**Built**
- `app/(marketing)/[locale]/page.tsx`: the landing at `/en`, `/az`, `/ru`, `/tr` (before this it returned 404). Sections:
  - a sticky header with Features, Privacy, Sign in and Get started;
  - a hero with the product preview;
  - the world map, with the visited, planned, wishlist and dream colours;
  - a 9-card feature grid: routes, budget, bookings, documents, packing, memories, AI, SOS, language;
  - three steps: plan, travel, remember;
  - a "Private by default" section that lists only what exists today: the PIN, two-factor sign-in, encrypted offline copies and share links;
  - a closing call to action;
  - a footer with language links between `/en`, `/az`, `/ru` and `/tr`.
- `components/marketing/product-preview.tsx`: a mockup of the dashboard drawn with the app's own cards and tokens, filled with a sample Lisbon trip. It has no fake reviews or testimonials.
- Design: Atlas's tokens (paper background, vermilion accent, Fraunces headings, `.card`, `.eyebrow`), so dark mode works too.
- SEO: a localized title and description, hreflang alternates for every locale plus x-default (via `hreflangAlternates`), and Open Graph and Twitter metadata.
- Texts: 59 new keys under `marketing.*` in `messages/en.json`. `npm run i18n:sync` added them to az, ru and tr as empty values, and `npm run i18n:check` passes. Sample data (Lisbon, place names) stays in the code.
- The "only the scaffold exists" notes in `docs/i18n.md` and the marketing layout are updated.

**Checks:** `tsc`, `eslint`, `vitest` (1280 tests) and `next build` all pass. I checked the page in the browser.

**Left open on purpose**
- "Get started" goes to `/login` (`START_HREF` in the page). Change it to `/signup` once sign-up exists (phase 2).
- The page inherits `noindex` from the root layout, so search engines won't index it until sign-up opens. There is no sitemap or OG image yet.
- `/` still sends logged-out visitors to `/login`, not to `/{locale}` (step 21 rule).
- Pricing, features, about, legal and contact pages are not built yet.
