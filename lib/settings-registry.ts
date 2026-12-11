import { tr } from "@/lib/i18n";
/**
 * Every Settings group, its sections and the settings the search box can find. Shared by the left nav,
 * the mobile select and the search. Pure data: no React, so tests can check it.
 */
export const SETTINGS_GROUPS = ["account", "travel", "security", "services", "data", "about"] as const;
export type SettingsGroup = (typeof SETTINGS_GROUPS)[number];

export type SettingsSectionMeta = { id: string; title: string };
export type SettingsEntry = { label: string; group: SettingsGroup; anchor: string; section: string; keywords?: string };

export const GROUP_META: Record<SettingsGroup, { title: string; sections: SettingsSectionMeta[] }> = {
  account: {
    get title() { return tr("settings.account"); },
    sections: [
      { id: "profile", get title() { return tr("settings.profile"); } },
      { id: "appearance", get title() { return tr("settings.appearance"); } },
      { id: "units", get title() { return tr("settings.units.title"); } },
      { id: "home", get title() { return tr("settings.homeTitle"); } },
    ],
  },
  travel: {
    get title() { return tr("settings.nav.groups.travel"); },
    sections: [
      { id: "planning", get title() { return tr("settings.planning.title"); } },
      { id: "notifications", get title() { return tr("settings.notificationsTitle"); } },
      { id: "language", get title() { return tr("settings.languageTitle"); } },
      { id: "safety", get title() { return tr("settings.safety.title"); } },
    ],
  },
  security: {
    get title() { return tr("settings.nav.groups.security"); },
    sections: [
      { id: "security", get title() { return tr("settings.securityTitle"); } },
      { id: "sessions", get title() { return tr("settings.sessions.title"); } },
      { id: "documents", get title() { return tr("settings.documents.title"); } },
      { id: "sharing", get title() { return tr("settings.shareLinksTitle"); } },
      { id: "activity", get title() { return tr("settings.documents.activity"); } },
    ],
  },
  services: {
    get title() { return tr("settings.nav.groups.services"); },
    sections: [
      { id: "ai", get title() { return tr("settings.aiTitle"); } },
      { id: "integrations", get title() { return tr("settings.integrations.title"); } },
      { id: "enrichment", get title() { return tr("settings.enrichmentTitle"); } },
      { id: "storage", get title() { return tr("settings.storage.title"); } },
    ],
  },
  data: {
    get title() { return tr("settings.nav.groups.data"); },
    sections: [
      { id: "cleanup", get title() { return tr("settings.cleanup.title"); } },
      { id: "backup", get title() { return tr("settings.data.title"); } },
      { id: "recap", get title() { return tr("settings.recapTitle"); } },
      { id: "sample", get title() { return tr("settings.sample.title"); } },
      { id: "danger", get title() { return tr("settings.danger.title"); } },
    ],
  },
  about: {
    get title() { return tr("settings.about.title"); },
    sections: [{ id: "data-sources", get title() { return tr("settings.about.dataSources"); } }],
  },
};

const e = (group: SettingsGroup, section: string, anchor: string, label: string, keywords?: string): SettingsEntry => ({ group, section, anchor, label, keywords });

/** What the search box finds. The anchor is the id of the row (or section) on its page. */
export const SETTINGS_ENTRIES: SettingsEntry[] = [
  e("account", "profile", "s-display-name", "Display name", "name greeting"),
  e("account", "profile", "s-base-currency", "Base currency", "currency money totals eur usd"),
  e("account", "appearance", "s-theme", "Theme", "dark light mode appearance colour"),
  e("account", "units", "s-date-format", "Date format", "dates dd mm yyyy"),
  e("account", "units", "s-time-format", "Time format", "24h 12h clock am pm"),
  e("account", "units", "s-distance", "Distance", "km miles mi kilometres units"),
  e("account", "units", "s-temperature", "Temperature", "celsius fahrenheit weather"),
  e("account", "units", "s-week-start", "Week starts on", "monday sunday calendar"),
  e("account", "units", "s-number-format", "Number format", "decimal comma separator"),
  e("account", "home", "s-home-city", "Home city", "home time zone timezone jet lag"),
  e("account", "home", "s-passport", "Passport country", "passport nationality visa"),
  e("account", "home", "s-birth-date", "Birth date", "birthday"),
  e("travel", "planning", "s-cash-margin", "Cash margin (%)", "cash plan currency exchange"),
  e("travel", "planning", "s-dream-trips", "Show dream trips by default", "dream wishlist"),
  e("travel", "planning", "s-check-times", "Default check-in and check-out times", "hotel accommodation"),
  e("travel", "planning", "s-visit-durations", "Default visit durations", "place category minutes"),
  e("travel", "planning", "s-memory-prompt", "Daily memory prompt", "journal reminder"),
  e("travel", "planning", "s-packing-days", "Start packing reminder", "packing reminder"),
  e("travel", "planning", "s-visa-buffer", "Visa apply-by buffer", "visa apply processing"),
  e("travel", "planning", "s-visa-suggestions", "Visa suggestions (unverified)", "visa passport index"),
  e("travel", "notifications", "s-permission", "Browser notifications", "permission push alerts test"),
  e("travel", "notifications", "s-notify-types", "Notification types", "check-in cancellation payment packing document expiry budget memory on this day practice"),
  e("travel", "notifications", "s-quiet-hours", "Quiet hours", "do not disturb night"),
  e("travel", "language", "s-card-directions", "Card directions", "flashcards"),
  e("travel", "language", "s-daily-goal", "Daily goal", "new cards per day minutes"),
  e("travel", "language", "s-speech", "Speech voices", "voice tts speed transliteration pronunciation"),
  e("travel", "language", "s-recordings", "Delete my recordings", "recordings microphone"),
  e("travel", "safety", "s-emergency-contacts", "Emergency contacts", "sos emergency family call whatsapp telegram"),
  e("travel", "safety", "s-sleep-times", "Usual bedtime and wake-up", "sleep jet lag bed wake"),
  e("travel", "safety", "s-sleep-adapt", "How fast you adapt", "jet lag slow normal"),
  e("security", "security", "s-authenticator", "Authenticator app", "two-factor 2fa totp mfa"),
  e("security", "security", "s-recovery-codes", "Recovery codes", "authenticator lost backup codes"),
  e("security", "security", "s-pin", "PIN for sensitive documents", "pin vault lock"),
  e("security", "security", "s-lock-after", "Lock again after", "pin timeout auto-lock"),
  e("security", "sessions", "sessions", "Sessions", "devices sign out logout browsers"),
  e("security", "documents", "s-offline-copies", "Offline copies", "offline documents encrypted"),
  e("security", "documents", "s-offline-passphrase", "Offline passphrase", "password passphrase offline"),
  e("security", "documents", "s-offline-storage", "Offline storage on this device", "cache indexeddb clear"),
  e("security", "sharing", "sharing", "Share links", "share public link revoke emergency"),
  e("security", "activity", "activity", "Activity log", "audit sign-ins history csv"),
  e("services", "ai", "s-ai-limits", "AI spend limits", "monthly daily usd budget claude"),
  e("services", "ai", "s-ai-models", "AI models", "assistant extraction claude"),
  e("services", "ai", "s-ai-features", "AI features", "language ai web search"),
  e("services", "ai", "s-ai-retention", "Conversation retention", "chats history delete"),
  e("services", "integrations", "integrations", "Integrations", "api keys tomtom unsplash foursquare ticketmaster status test"),
  e("services", "enrichment", "enrichment", "Background enrichment", "covers coordinates geocode photos batch"),
  e("services", "storage", "storage", "Storage", "space files photos originals size"),
  e("data", "cleanup", "cleanup", "Find duplicates", "duplicates merge cleanup"),
  e("data", "backup", "backup", "Export & backup", "export import backup zip json csv"),
  e("data", "backup", "s-backup-reminder", "Backup reminder", "backup monthly weekly"),
  e("data", "recap", "recap", "Year recap", "story year review"),
  e("data", "sample", "sample", "Sample data", "demo example"),
  e("data", "danger", "danger", "Delete all my data", "danger delete erase wipe account"),
  e("about", "data-sources", "data-sources", "Data sources", "licenses attribution open data airports airlines openflights odbl wikidata"),
];

/** Lower-case words of a query, all of which must appear in the label, section or keywords. */
export function searchSettings(query: string, entries: SettingsEntry[] = SETTINGS_ENTRIES): SettingsEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const sectionTitle = (s: SettingsEntry) => GROUP_META[s.group].sections.find((x) => x.id === s.section)?.title ?? "";
  const scored = entries
    .map((s) => {
      const label = s.label.toLowerCase();
      const hay = `${label} ${sectionTitle(s).toLowerCase()} ${s.keywords ?? ""}`;
      if (!words.every((w) => hay.includes(w))) return null;
      const score = words.reduce((n, w) => n + (label.startsWith(w) ? 3 : label.includes(w) ? 2 : 1), 0);
      return { s, score };
    })
    .filter((x): x is { s: SettingsEntry; score: number } => x !== null);
  return scored.sort((a, b) => b.score - a.score).map((x) => x.s);
}

export const settingsHref = (s: Pick<SettingsEntry, "group" | "anchor">) => `/settings/${s.group}#${s.anchor}`;

/** The group a section id lives in, for old links such as /settings#security. */
export function groupOfSection(id: string): SettingsGroup | null {
  for (const g of SETTINGS_GROUPS) if (GROUP_META[g].sections.some((s) => s.id === id)) return g;
  return null;
}
