"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Building2, Check, Globe, Hospital, Landmark, Loader2, LocateFixed, Mail, Map, MapPin, MessageCircle, MessagesSquare, Navigation, Phone, Pill, Send, Share2, Shield, ShieldAlert, Siren, Users, Volume2, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { saveSosChecklist } from "@/actions/safety";
import { mailHref, safeUrl, telHref } from "@/lib/country-info";
import { fmtDate } from "@/lib/dates";
import type { HelpKind, NearbyResult } from "@/lib/geocode";
import type { EmergencyPhrase } from "@/lib/language/emergency";
import { useSpeech } from "@/lib/language/speech";
import type { EmergencyContact } from "@/lib/prefs";
import { directionsHref, formatCoords, LOST_PASSPORT_STEPS, locationSmsHref, mapHref, numberTiles, telegramHref, whatsappHref, type LostPassportStep, type SosCountry, type SosEmbassy, type SosStay, type SosTransport } from "@/lib/sos";
import { fetchNearby, pendingChecklist, readNearby, reverseAddress, setPendingChecklist, writeNearby, type NearbyCache, type NearbyLists } from "@/lib/sos-client";
import { cn } from "@/lib/utils";
import { BigAction, CallTile, CopyButton, InfoRow, SosHint, SosSection } from "./sos-ui";

/* ------------------------------------------------------------ numbers */

const NUMBER_LABEL = {
  get general() { return tr("sos.numbers.general"); },
  get police() { return tr("sos.numbers.police"); },
  get ambulance() { return tr("sos.numbers.ambulance"); },
  get fire() { return tr("sos.numbers.fire"); },
};

export function EmergencyNumbers({ country }: { country: SosCountry | null }) {
  const tx = useTranslations();
  const { tiles, fallback } = numberTiles(country?.numbers);
  return (
    <section aria-label={tx("sos.numbers.title")} className="flex flex-col gap-2">
      <div className={cn("grid gap-2", tiles.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
        {tiles.map((t) => (
          <CallTile key={t.key} href={telHref(t.number) ?? `tel:${t.number}`} label={NUMBER_LABEL[t.key]} number={t.number} className={t.key === "general" && tiles.length % 2 === 1 ? "col-span-2" : undefined} />
        ))}
      </div>
      {fallback && (
        <div className="card flex flex-col gap-2 p-4 text-sm">
          <p className="font-medium">{tx("sos.numbers.fallback")}</p>
          {country && (
            <a href={`/countries/${country.id}?tab=prepare&sub=essentials`} className="font-medium text-accent underline-offset-4 hover:underline">
              {tx("sos.numbers.add")}
            </a>
          )}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------ my location */

type Fix = { lat: number; lng: number; accuracy: number; address: string | null };

/** Reads the position once, on tap. It stays in this page's memory only: never stored or sent anywhere but TomTom. */
export function MyLocation({ online, onFix }: { online: boolean; onFix?: (p: { lat: number; lng: number } | null) => void }) {
  const t = useTranslations();
  const [fix, setFix] = useState<Fix | null>(null);
  const [state, setState] = useState<"idle" | "reading" | "denied" | "error">("idle");

  const read = () => {
    if (!("geolocation" in navigator)) return setState("error");
    setState("reading");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const base = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) };
        setFix({ ...base, address: null });
        setState("idle");
        onFix?.(base);
        if (navigator.onLine) {
          const address = await reverseAddress(base.lat, base.lng);
          setFix((f) => (f && f.lat === base.lat && f.lng === base.lng ? { ...f, address } : f));
        }
      },
      (err) => {
        setState(err.code === err.PERMISSION_DENIED ? "denied" : "error");
        onFix?.(null);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  const text = fix ? [fix.address, formatCoords(fix.lat, fix.lng)].filter(Boolean).join(" · ") : "";
  const maps = fix ? mapHref({ lat: fix.lat, lng: fix.lng }) : null;
  const share = async () => {
    if (!fix) return;
    const message = t("sos.location.shareMessage");
    if (navigator.share) {
      try {
        await navigator.share({ title: t("sos.location.title"), text: `${message} ${text}`, url: maps ?? undefined });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    window.location.href = locationSmsHref(fix.lat, fix.lng, fix.address, message);
  };

  return (
    <SosSection id="sos-location" icon={LocateFixed} title={t("sos.location.title")}>
      {!fix ? (
        <>
          <BigAction icon={state === "reading" ? Loader2 : LocateFixed} onClick={read} disabled={state === "reading"} className="w-full [&_svg]:data-[spin]:animate-spin">
            {state === "reading" ? t("sos.location.finding") : t("sos.location.show")}
          </BigAction>
          {state === "denied" && <SosHint>{t("sos.location.denied")}</SosHint>}
          {state === "error" && <SosHint>{t("sos.location.error")}</SosHint>}
          <SosHint>{t("sos.location.privacy")}</SosHint>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <p className="font-display text-2xl font-semibold tabular-nums select-text">{formatCoords(fix.lat, fix.lng)}</p>
            {fix.address ? <p className="text-base select-text">{fix.address}</p> : <SosHint>{online ? t("sos.location.lookingUp") : t("sos.location.offline")}</SosHint>}
            <SosHint>{t("sos.location.accuracy", { meters: fix.accuracy })}</SosHint>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <CopyButton value={text} label={t("common.copy")} />
            <BigAction icon={Share2} onClick={() => void share()}>
              {t("common.share")}
            </BigAction>
            <BigAction icon={Map} href={maps} external>
              {t("common.viewMap")}
            </BigAction>
            <BigAction icon={LocateFixed} onClick={read}>
              {t("sos.location.update")}
            </BigAction>
          </div>
        </>
      )}
    </SosSection>
  );
}

/* ------------------------------------------------------------ where I'm staying */

export function StayCard({ stay, tonight }: { stay: SosStay | null; tonight: boolean }) {
  const t = useTranslations();
  return (
    <SosSection id="sos-stay" icon={Building2} title={tonight ? t("sos.stay.tonight") : t("sos.stay.next")}>
      {!stay ? (
        <SosHint>
          {t.rich("sos.stay.none", {
            link: (c) => (
              <a href="/bookings" className="font-medium text-accent">
                {c}
              </a>
            ),
          })}
        </SosHint>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-xl font-semibold">{stay.title}</p>
            {stay.address && <p className="text-base select-text">{stay.address}</p>}
            {stay.localAddress && (
              <p className="text-base select-text" lang="und">
                {stay.localAddress}
              </p>
            )}
            {!tonight && stay.checkIn && <SosHint>{t("common.from")} {fmtDate(stay.checkIn)}</SosHint>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {stay.phone && telHref(stay.phone) && (
              <BigAction icon={Phone} href={telHref(stay.phone)}>
                {t("sos.stay.call")}
              </BigAction>
            )}
            <BigAction icon={MapPin} href={mapHref({ lat: stay.lat, lng: stay.lng, address: stay.address, label: stay.title })} external>
              {t("common.viewMap")}
            </BigAction>
            {stay.lat != null && stay.lng != null && (
              <BigAction icon={Navigation} href={directionsHref({ lat: stay.lat, lng: stay.lng })} external>
                {t("bookings.card.directions")}
              </BigAction>
            )}
            {stay.address && <CopyButton value={[stay.title, stay.address].join(", ")} label={t("sos.stay.copyAddress")} />}
          </div>
        </>
      )}
    </SosSection>
  );
}

/* ------------------------------------------------------------ embassy */

const embassyEmpty = (e: SosEmbassy) => !e.name && !e.phone && !e.emergencyPhone && !e.email && !e.address && !e.url;

export function EmbassyCard({ country, passportName }: { country: SosCountry | null; passportName: string | null }) {
  const t = useTranslations();
  const e = country?.embassy;
  return (
    <SosSection id="sos-embassy" icon={Landmark} title={passportName ? t("sos.embassy.titleNamed", { country: passportName }) : t("sos.embassy.title")}>
      {!country || !e || embassyEmpty(e) ? (
        <SosHint>
          {t("sos.embassy.none")}{" "}
          {country && (
            <a href={`/countries/${country.id}?tab=prepare&sub=essentials`} className="font-medium text-accent">
              {t("sos.embassy.add")}
            </a>
          )}
        </SosHint>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {e.name && <p className="text-lg font-semibold">{e.name}</p>}
            {e.address && <InfoRow label={t("common.address")}>{e.address}</InfoRow>}
            {e.phone && <InfoRow label={t("common.phone")}>{e.phone}</InfoRow>}
            {e.emergencyPhone && <InfoRow label={t("sos.embassy.emergencyLine")}>{e.emergencyPhone}</InfoRow>}
            {e.email && <InfoRow label={t("auth.email")}>{e.email}</InfoRow>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {telHref(e.emergencyPhone) && (
              <BigAction icon={Siren} href={telHref(e.emergencyPhone)} className="border-danger/40 text-danger">
                {t("sos.embassy.emergencyLine")}
              </BigAction>
            )}
            {telHref(e.phone) && (
              <BigAction icon={Phone} href={telHref(e.phone)}>
                {t("sos.stay.call")}
              </BigAction>
            )}
            {mailHref(e.email) && (
              <BigAction icon={Mail} href={mailHref(e.email)}>
                {t("auth.email")}
              </BigAction>
            )}
            {e.address && (
              <BigAction icon={MapPin} href={mapHref({ address: e.address, label: e.name })} external>
                {t("common.viewMap")}
              </BigAction>
            )}
            {safeUrl(e.url) && (
              <BigAction icon={Globe} href={safeUrl(e.url)} external>
                {t("common.website")}
              </BigAction>
            )}
          </div>
        </>
      )}
    </SosSection>
  );
}

/* ------------------------------------------------------------ contacts at home */

export function ContactsCard({ contacts }: { contacts: EmergencyContact[] }) {
  const t = useTranslations();
  return (
    <SosSection id="sos-contacts" icon={Users} title={t("sos.contacts.title")}>
      {!contacts.length ? (
        <SosHint>
          {t.rich("sos.contacts.none", {
            link: (c) => (
              <a href="/settings/travel#safety" className="font-medium text-accent">
                {c}
              </a>
            ),
          })}
        </SosHint>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {contacts.map((c) => {
            const wa = c.whatsapp ? whatsappHref(c.phone) : null;
            const tg = c.telegram ? telegramHref(c.telegram) : null;
            return (
              <li key={c.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="text-lg font-semibold">{c.name}</p>
                  <p className="text-sm text-muted">{[c.relation, c.phone].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {telHref(c.phone) && (
                    <BigAction icon={Phone} href={telHref(c.phone)}>
                      {t("sos.stay.call")}
                    </BigAction>
                  )}
                  <BigAction icon={MessageCircle} href={`sms:${c.phone.replace(/[^\d+]/g, "")}`}>
                    {t("sos.contacts.message")}
                  </BigAction>
                  {wa && (
                    <BigAction icon={MessagesSquare} href={wa} external>
                      WhatsApp
                    </BigAction>
                  )}
                  {tg && (
                    <BigAction icon={Send} href={tg} external>
                      Telegram
                    </BigAction>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </SosSection>
  );
}

/* ------------------------------------------------------------ phrases */

function PhraseRow({ phrase, lang, speak, canSpeak, onShow }: { phrase: EmergencyPhrase; lang: string; speak: (t: string) => void; canSpeak: boolean; onShow: () => void }) {
  const tx = useTranslations();
  return (
    <li className="flex items-center gap-2 py-2.5">
      <button type="button" onClick={onShow} className="min-w-0 flex-1 rounded-lg text-start focus-visible:outline-2 focus-visible:outline-accent">
        <span className="block text-sm text-muted">{phrase.english}</span>
        <span lang={lang} className="block text-xl font-medium leading-snug">
          {phrase.local}
        </span>
        {phrase.translit && <span className="block text-sm text-muted">{phrase.translit}</span>}
      </button>
      {canSpeak && (
        <button type="button" onClick={() => speak(phrase.local)} className="grid size-12 shrink-0 place-items-center rounded-xl border border-border bg-surface hover:bg-surface-2" aria-label={tx("sos.phrases.say", { phrase: phrase.english })}>
          <Volume2 className="size-5" />
        </button>
      )}
    </li>
  );
}

export function PhrasesCard({ lang, name, phrases, onShow }: { lang: string | null; name: string | null; phrases: EmergencyPhrase[]; onShow: (p: EmergencyPhrase) => void }) {
  const t = useTranslations();
  const speech = useSpeech(lang ?? "en");
  return (
    <SosSection id="sos-phrases" icon={MessagesSquare} title={name ? t("sos.phrases.titleNamed", { language: name }) : t("sos.phrases.title")}>
      {!lang || !phrases.length ? (
        <SosHint>
          {t.rich("sos.phrases.none", {
            link: (c) => (
              <a href={lang ? `/language/${lang}` : "/language"} className="font-medium text-accent">
                {c}
              </a>
            ),
          })}
        </SosHint>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border">
            {phrases.map((p) => (
              <PhraseRow key={p.english} phrase={p} lang={lang} speak={speech.speak} canSpeak={speech.available === true} onShow={() => onShow(p)} />
            ))}
          </ul>
          <SosHint>{t("sos.phrases.tapToShow")}</SosHint>
        </>
      )}
    </SosSection>
  );
}

/* ------------------------------------------------------------ nearby help */

const HELP_META: Record<HelpKind, { label: string; icon: typeof Hospital }> = {
  hospital: { get label() { return tr("sos.nearby.hospitals"); }, icon: Hospital },
  pharmacy: { get label() { return tr("sos.nearby.pharmacies"); }, icon: Pill },
  police: { get label() { return tr("sos.numbers.police"); }, icon: Shield },
};

function distanceText(m: number | null) {
  if (m == null) return null;
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : tr("units.distanceKm", { value: (m / 1000).toFixed(1) });
}

/**
 * Hospitals, pharmacies and police stations around my position (when I share it) or the hotel. The list
 * around the hotel is kept on this device for offline use; one around my position is not.
 */
export function NearbyHelp({ online, stay, here }: { online: boolean; stay: SosStay | null; here: { lat: number; lng: number } | null }) {
  const t = useTranslations();
  const stayPoint = stay && stay.lat != null && stay.lng != null ? { lat: stay.lat, lng: stay.lng } : null;
  const [lists, setLists] = useState<NearbyCache | null>(() => (stay ? readNearby(stay.id) : null));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pre-fetch around the hotel when online, and keep it for offline use (once a day at most).
  useEffect(() => {
    if (!online || !stay || !stayPoint) return;
    const cached = readNearby(stay.id);
    if (cached && Date.now() - Date.parse(cached.at) < 86_400_000) return;
    let gone = false;
    fetchNearby(stayPoint.lat, stayPoint.lng)
      .then((results) => {
        const value: NearbyCache = { at: new Date().toISOString(), origin: "stay", label: stay.title, results };
        writeNearby(stay.id, value);
        if (!gone) setLists((l) => (l?.origin === "location" ? l : value));
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the stay's id and point are what matter
  }, [online, stay?.id, stayPoint?.lat, stayPoint?.lng]);

  const searchHere = async () => {
    if (!here) return;
    setLoading(true);
    setError(null);
    try {
      const results: NearbyLists = await fetchNearby(here.lat, here.lng);
      setLists({ at: new Date().toISOString(), origin: "location", label: "you", results });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("sos.nearby.failed"));
    } finally {
      setLoading(false);
    }
  };

  const empty = lists && Object.values(lists.results).every((l) => !l.length);
  return (
    <SosSection id="sos-nearby" icon={Hospital} title={t("sos.nearby.title")} aside={!online ? <WifiOff className="size-4 text-muted" aria-label={t("documents.offline.badge")} /> : undefined}>
      {here && online && (
        <BigAction icon={loading ? Loader2 : LocateFixed} onClick={() => void searchHere()} disabled={loading}>
          {t("sos.nearby.searchHere")}
        </BigAction>
      )}
      {!lists ? (
        <SosHint>{!online ? t("sos.nearby.needsConnection") : stayPoint ? t("sos.nearby.lookingAroundStay") : t("sos.nearby.tapLocation")}</SosHint>
      ) : (
        <>
          <SosHint>
            {lists.origin === "stay" ? t("sos.sosSections.around", { label: lists.label }) : t("sos.sosSections.aroundLocation")} · {lists.origin === "stay" ? `cached on ${fmtDate(lists.at.slice(0, 10))}` : "just now"}
          </SosHint>
          {empty && <SosHint>{t("sos.nearby.nothing")}</SosHint>}
          {(Object.keys(HELP_META) as HelpKind[]).map((k) => {
            const items: NearbyResult[] = lists.results[k] ?? [];
            if (!items.length) return null;
            const M = HELP_META[k];
            return (
              <div key={k} className="flex flex-col gap-1">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <M.icon className="size-4 text-accent" aria-hidden /> {M.label}
                </h3>
                <ul className="flex flex-col divide-y divide-border">
                  {items.slice(0, 3).map((r) => (
                    <li key={r.id} className="flex items-center gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{r.name}</p>
                        <p className="text-sm text-muted">{[distanceText(r.distance), r.address].filter(Boolean).join(" · ")}</p>
                      </div>
                      {r.phone && telHref(r.phone) && (
                        <a href={telHref(r.phone)!} className="grid size-12 shrink-0 place-items-center rounded-xl border border-border bg-surface" aria-label={t("sos.nearby.call", { name: r.name })}>
                          <Phone className="size-5" />
                        </a>
                      )}
                      <a href={directionsHref(r)} target="_blank" rel="noreferrer" className="grid size-12 shrink-0 place-items-center rounded-xl border border-border bg-surface" aria-label={t("sos.nearby.directions", { name: r.name })}>
                        <Navigation className="size-5" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </>
      )}
      {error && <SosHint className="text-danger">{error}</SosHint>}
    </SosSection>
  );
}

/* ------------------------------------------------------------ lost passport */

const STEP_TEXT: Record<LostPassportStep, string> = {
  get embassy() { return tr("sos.passport.embassy"); },
  get police() { return tr("sos.passport.police"); },
  get copy() { return tr("sos.passport.copy"); },
  get airline() { return tr("sos.passport.airline"); },
};

export function LostPassport({ tripId, saved, country, flights, online }: { tripId: string; saved: Record<string, boolean>; country: SosCountry | null; flights: SosTransport[]; online: boolean }) {
  const t = useTranslations();
  const [state, setState] = useState<Record<string, boolean>>(() => ({ ...saved, ...(pendingChecklist(tripId) ?? {}) }));

  // Ticks made offline are sent once the connection is back.
  useEffect(() => {
    const pending = pendingChecklist(tripId);
    if (!online || !pending) return;
    void saveSosChecklist(tripId, pending).then((r) => r.ok && setPendingChecklist(tripId, null));
  }, [online, tripId]);

  const toggle = async (step: LostPassportStep) => {
    const next = { ...state, [step]: !state[step] };
    setState(next);
    const res = await saveSosChecklist(tripId, next).catch(() => ({ ok: false as const, error: "offline" }));
    if (res.ok) setPendingChecklist(tripId, null);
    else {
      setPendingChecklist(tripId, next);
      if (online) toast.error(res.error);
    }
  };

  const e = country?.embassy;
  const done = LOST_PASSPORT_STEPS.filter((s) => state[s]).length;
  return (
    <SosSection id="sos-passport" icon={ShieldAlert} title={t("sos.passport.title")} aside={<span className="text-sm text-muted tabular-nums">{done}/{LOST_PASSPORT_STEPS.length}</span>}>
      <ol className="flex flex-col gap-2">
        {LOST_PASSPORT_STEPS.map((s) => (
          <li key={s} className="flex flex-col gap-2 rounded-xl border border-border p-3">
            <label className="flex min-h-10 cursor-pointer items-center gap-3">
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg border-2", state[s] ? "border-visited bg-visited text-white" : "border-border")}>{state[s] && <Check className="size-4" />}</span>
              <input type="checkbox" className="sr-only" checked={Boolean(state[s])} onChange={() => void toggle(s)} />
              <span className={cn("text-base font-medium", state[s] && "text-muted line-through")}>{STEP_TEXT[s]}</span>
            </label>
            {s === "embassy" && e && (telHref(e.emergencyPhone ?? e.phone) || mailHref(e.email)) && (
              <div className="flex flex-wrap gap-2">
                {telHref(e.emergencyPhone ?? e.phone) && (
                  <BigAction icon={Phone} href={telHref(e.emergencyPhone ?? e.phone)}>
                    {t("sos.passport.callEmbassy")}
                  </BigAction>
                )}
                {mailHref(e.email) && (
                  <BigAction icon={Mail} href={mailHref(e.email)}>
                    {t("auth.email")}
                  </BigAction>
                )}
              </div>
            )}
            {s === "police" && country && telHref(country.numbers.police ?? country.numbers.general) && (
              <BigAction icon={Siren} href={telHref(country.numbers.police ?? country.numbers.general)}>
                {t("sos.passport.callPolice", { number: country.numbers.police ?? country.numbers.general ?? "" })}
              </BigAction>
            )}
            {s === "copy" && (
              <div className="flex flex-wrap gap-2">
                <BigAction icon={Shield} href="/offline-documents">
                  {t("sos.passport.offlineCopy")}
                </BigAction>
                <BigAction icon={Building2} href="/documents">
                  {t("common.documents")}
                </BigAction>
              </div>
            )}
            {s === "airline" &&
              (flights.length ? (
                <ul className="flex flex-col gap-1 text-sm">
                  {flights.slice(0, 4).map((f) => (
                    <li key={f.id}>
                      <a href="/bookings" className="font-medium text-accent">
                        {f.title}
                      </a>{" "}
                      <span className="text-muted">{f.departLocal ? fmtDate(f.departLocal.slice(0, 10)) : ""}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <SosHint>{t("sos.passport.noFlights")}</SosHint>
              ))}
          </li>
        ))}
      </ol>
      {!online && <SosHint>{t("sos.passport.offlineTicks")}</SosHint>}
    </SosSection>
  );
}
