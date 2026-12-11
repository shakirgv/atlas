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

// Labels are read at use time so they follow the interface language; keywords stay English as extra search terms.
const e = (group: SettingsGroup, section: string, anchor: string, label: () => string, keywords?: string): SettingsEntry => ({
  group,
  section,
  anchor,
  get label() {
    return label();
  },
  keywords,
});

/** What the search box finds. The anchor is the id of the row (or section) on its page. */
export const SETTINGS_ENTRIES: SettingsEntry[] = [
  e("account", "profile", "s-display-name", () => tr("settings.displayName"), "name greeting"),
  e("account", "profile", "s-base-currency", () => tr("settings.profileFields.baseCurrency"), "currency money totals eur usd"),
  e("account", "appearance", "s-theme", () => tr("settings.appearanceFields.theme"), "dark light mode appearance colour"),
  e("account", "units", "s-date-format", () => tr("settings.units.dateFormat"), "dates dd mm yyyy"),
  e("account", "units", "s-time-format", () => tr("settings.units.timeFormat"), "24h 12h clock am pm"),
  e("account", "units", "s-distance", () => tr("settings.units.distance"), "km miles mi kilometres units"),
  e("account", "units", "s-temperature", () => tr("settings.units.temperature"), "celsius fahrenheit weather"),
  e("account", "units", "s-week-start", () => tr("settings.units.weekStart"), "monday sunday calendar"),
  e("account", "units", "s-number-format", () => tr("settings.units.numberFormat"), "decimal comma separator"),
  e("account", "home", "s-home-city", () => tr("settings.home.homeCity"), "home time zone timezone jet lag"),
  e("account", "home", "s-passport", () => tr("settings.home.passportCountry"), "passport nationality visa"),
  e("account", "home", "s-birth-date", () => tr("settings.home.birthDate"), "birthday"),
  e("travel", "planning", "s-cash-margin", () => tr("settings.cashMargin"), "cash plan currency exchange"),
  e("travel", "planning", "s-dream-trips", () => tr("settings.planning.showDreamTrips"), "dream wishlist"),
  e("travel", "planning", "s-check-times", () => tr("settings.search.defaultCheckInAnd"), "hotel accommodation"),
  e("travel", "planning", "s-visit-durations", () => tr("settings.planning.visitDurations"), "place category minutes"),
  e("travel", "planning", "s-memory-prompt", () => tr("settings.planning.memoryPrompt"), "journal reminder"),
  e("travel", "planning", "s-packing-days", () => tr("settings.planning.packingDays"), "packing reminder"),
  e("travel", "planning", "s-visa-buffer", () => tr("settings.search.visaApplyByBuffer"), "visa apply processing"),
  e("travel", "planning", "s-visa-suggestions", () => tr("settings.visaSuggestions.title"), "visa passport index"),
  e("travel", "notifications", "s-permission", () => tr("settings.notifications.browserNotifications"), "permission push alerts test"),
  e("travel", "notifications", "s-notify-types", () => tr("settings.search.notificationTypes"), "check-in cancellation payment packing document expiry budget memory on this day practice"),
  e("travel", "notifications", "s-quiet-hours", () => tr("settings.notifications.quietHours"), "do not disturb night"),
  e("travel", "language", "s-card-directions", () => tr("settings.search.cardDirections"), "flashcards"),
  e("travel", "language", "s-daily-goal", () => tr("settings.search.dailyGoal"), "new cards per day minutes"),
  e("travel", "language", "s-speech", () => tr("settings.search.speechVoices"), "voice tts speed transliteration pronunciation"),
  e("travel", "language", "s-recordings", () => tr("settings.language.deleteRecordings"), "recordings microphone"),
  e("travel", "safety", "s-emergency-contacts", () => tr("settings.safety.contactsHeading"), "sos emergency family call whatsapp telegram"),
  e("travel", "safety", "s-sleep-times", () => tr("settings.safety.sleepTimes"), "sleep jet lag bed wake"),
  e("travel", "safety", "s-sleep-adapt", () => tr("settings.safety.adapt"), "jet lag slow normal"),
  e("security", "security", "s-authenticator", () => tr("settings.security.authenticator"), "two-factor 2fa totp mfa"),
  e("security", "security", "s-recovery-codes", () => tr("settings.securityFields.recoveryCodes"), "authenticator lost backup codes"),
  e("security", "security", "s-pin", () => tr("settings.security.pinSectionTitle"), "pin vault lock"),
  e("security", "security", "s-lock-after", () => tr("settings.security.lockAfter"), "pin timeout auto-lock"),
  e("security", "sessions", "sessions", () => tr("settings.sessions.title"), "devices sign out logout browsers"),
  e("security", "documents", "s-offline-copies", () => tr("settings.offline.offlineCopies"), "offline documents encrypted"),
  e("security", "documents", "s-offline-passphrase", () => tr("settings.offline.passphrase"), "password passphrase offline"),
  e("security", "documents", "s-offline-storage", () => tr("settings.search.offlineStorageOnThis"), "cache indexeddb clear"),
  e("security", "sharing", "sharing", () => tr("settings.shareLinksTitle"), "share public link revoke emergency"),
  e("security", "activity", "activity", () => tr("settings.search.activityLog"), "audit sign-ins history csv"),
  e("services", "ai", "s-ai-limits", () => tr("settings.search.aiSpendLimits"), "monthly daily usd budget claude"),
  e("services", "ai", "s-ai-models", () => tr("settings.search.aiModels"), "assistant extraction claude"),
  e("services", "ai", "s-ai-features", () => tr("settings.search.aiFeatures"), "language ai web search"),
  e("services", "ai", "s-ai-retention", () => tr("settings.ai.retention"), "chats history delete"),
  e("services", "integrations", "integrations", () => tr("settings.integrations.title"), "api keys tomtom unsplash foursquare ticketmaster status test"),
  e("services", "enrichment", "enrichment", () => tr("settings.enrichmentTitle"), "covers coordinates geocode photos batch"),
  e("services", "storage", "storage", () => tr("settings.storage.title"), "space files photos originals size"),
  e("data", "cleanup", "cleanup", () => tr("settings.search.findDuplicates"), "duplicates merge cleanup"),
  e("data", "backup", "backup", () => tr("settings.data.title"), "export import backup zip json csv"),
  e("data", "backup", "s-backup-reminder", () => tr("settings.backup.reminder"), "backup monthly weekly"),
  e("data", "recap", "recap", () => tr("settings.recapTitle"), "story year review"),
  e("data", "sample", "sample", () => tr("settings.sample.title"), "demo example"),
  e("data", "danger", "danger", () => tr("settings.danger.all"), "danger delete erase wipe account"),
  e("about", "data-sources", "data-sources", () => tr("settings.about.dataSources"), "licenses attribution open data airports airlines openflights odbl wikidata"),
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
