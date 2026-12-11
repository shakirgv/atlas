"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { ArrowLeft, Contrast, Loader2, RefreshCw, Siren, WifiOff } from "lucide-react";
import { useOnline } from "@/hooks/use-online";
import { useNow } from "@/hooks/use-now";
import { useStoredChoice } from "@/hooks/use-stored-choice";
import { countryName } from "@/lib/countries";
import type { EmergencyPhrase } from "@/lib/language/emergency";
import type { MedicalCard } from "@/lib/medical";
import { cityOnDate, contextDate, pickTrip, stayTonight, taxiTargets, type SosData, type SosInsurance, type SosTrip } from "@/lib/sos";
import { CONTRAST_KEY, deviceToday, loadSos } from "@/lib/sos-client";
import { formatLocalTime, zoneCity } from "@/lib/timezones";
import { cn } from "@/lib/utils";
import { ConfirmProvider } from "@/components/ui/confirm";
import { NativeSelect } from "@/components/ui/input";
import { ContactsCard, EmbassyCard, EmergencyNumbers, LostPassport, MyLocation, NearbyHelp, PhrasesCard, StayCard } from "./sos-sections";
import { PrivateSections } from "./sos-private";
import { SosPrint } from "./sos-print";
import { TaxiCard } from "./taxi-card";
import { FullScreenCard } from "./sos-ui";

const WHEN_LABEL = {
  get current() { return tr("sos.when.current"); },
  get next() { return tr("sos.when.next"); },
  get last() { return tr("sos.when.last"); },
};

/** ?today=YYYY-MM-DD simulates a date (for checking a trip's SOS page ahead of time); ?trip= picks a trip. */
function readQuery() {
  if (typeof window === "undefined") return { today: null, trip: null };
  const sp = new URLSearchParams(window.location.search);
  const today = sp.get("today");
  return { today: today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : null, trip: sp.get("trip") };
}

function ago(iso: string) {
  return formatDistanceToNowStrict(new Date(iso), { addSuffix: true });
}

/**
 * The SOS page: one column, large type and big tap targets, everything needed in an emergency for the trip
 * and city of today. Works offline from the copy the service worker keeps (see lib/sos-client.ts).
 */
/** `preview` (development only) shows fixed data for a fixed date instead of loading. */
export function SosPage({ preview }: { preview?: { data: SosData; today: string } } = {}) {
  const tx = useTranslations();
  const online = useOnline();
  const now = useNow(30_000);
  const [query] = useState(readQuery);
  const today = query.today ?? preview?.today ?? (now ? deviceToday(now) : null);
  const [loaded, setLoaded] = useState<{ data: SosData | null; offline: boolean; error: string | null } | null>(preview ? { data: preview.data, offline: false, error: null } : null);
  const [refreshing, setRefreshing] = useState(false);
  const [tripId, setTripId] = useState<string | null>(query.trip);
  const [cityId, setCityId] = useState<string | null>(null);
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [phrase, setPhrase] = useState<{ p: EmergencyPhrase; lang: string } | null>(null);
  const [localEdits, setLocalEdits] = useState<Record<string, { local: string | null; translit: string | null }>>({});
  const [privateOpen, setPrivateOpen] = useState<{ insurance: SosInsurance | null; medical: MedicalCard } | null>(null);
  const [contrast, setContrast] = useStoredChoice(CONTRAST_KEY, ["off", "on"] as const);

  const isPreview = Boolean(preview);
  const refresh = useCallback(async (day: string) => {
    if (isPreview) return;
    setRefreshing(true);
    const res = await loadSos(day);
    setLoaded(res);
    setRefreshing(false);
  }, [isPreview]);

  useEffect(() => {
    if (!today || loaded) return;
    const t = setTimeout(() => void refresh(today), 0);
    return () => clearTimeout(t);
  }, [today, loaded, refresh]);

  // Back online: fetch a fresh copy.
  useEffect(() => {
    if (online && loaded?.offline && today) {
      const t = setTimeout(() => void refresh(today), 0);
      return () => clearTimeout(t);
    }
  }, [online, loaded?.offline, today, refresh]);

  const data = loaded?.data ?? null;
  const picked = data && today ? pickTrip(data.trips, today) : null;
  const trip: SosTrip | null = (data?.trips.find((t) => t.id === tripId) ?? picked?.trip ?? null) as SosTrip | null;
  const when = trip && picked?.trip.id === trip.id ? picked.when : null;
  const date = trip && today ? contextDate(trip, today) : today;
  const onDate = trip && date ? cityOnDate(trip, date) : { country: null, city: null };
  const city = (trip?.cities.find((c) => c.id === cityId) ?? onDate.city) || null;
  const country = (city ? trip?.countries.find((c) => c.id === city.countryId) : null) ?? onDate.country;
  const lang = country?.languages[0] ?? null;
  const book = lang ? data?.phrases[lang] : undefined;

  const stays = useMemo(() => (trip?.stays ?? []).map((s) => (localEdits[`stay:${s.id}`] ? { ...s, localAddress: localEdits[`stay:${s.id}`]!.local, translit: localEdits[`stay:${s.id}`]!.translit } : s)), [trip, localEdits]);
  const cityStays = city ? stays.filter((s) => !s.cityId || s.cityId === city.id) : stays;
  const stay = date ? (stayTonight(cityStays, date) ?? stayTonight(stays, date)) : null;
  const tonight = Boolean(stay && date && stay.checkIn && stay.checkOut && stay.checkIn <= date && date < stay.checkOut);
  const targets = useMemo(() => {
    if (!trip || !date) return [];
    return taxiTargets(trip, stay, city?.id ?? null, date).map((t) => (localEdits[t.id] ? { ...t, localAddress: localEdits[t.id]!.local, translit: localEdits[t.id]!.translit } : t));
  }, [trip, stay, city, date, localEdits]);
  const flights = (trip?.transport ?? []).filter((t) => t.type === "flight" && t.departLocal && date && t.departLocal.slice(0, 10) >= date);
  const passportName = data?.passportCountry ? countryName(data.passportCountry) : null;

  if (!loaded || !today)
    return (
      <main className="grid min-h-dvh place-items-center">
        <Loader2 className="size-6 animate-spin text-muted" aria-label={tx("common.loading")} />
      </main>
    );

  return (
    <ConfirmProvider>
      <main className={cn("min-h-dvh bg-bg text-ink print:hidden", contrast === "on" && "sos-hc")}>
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-16 pt-4 text-base sm:pt-6">
          <header className="no-print flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Link href="/" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted hover:text-ink" aria-label={tx("sos.backToAtlas")}>
                <ArrowLeft className="size-4" /> Atlas
              </Link>
              <div className="ms-auto flex items-center gap-1">
                <button type="button" onClick={() => setContrast(contrast === "on" ? "off" : "on")} aria-pressed={contrast === "on"} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium hover:bg-ink/5">
                  <Contrast className="size-4" /> {tx("sos.highContrast")}
                </button>
                {data && trip && <SosPrint data={data} trip={trip} country={country} stays={stays} privateOpen={privateOpen} />}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-danger text-white">
                <Siren className="size-6" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-3xl font-semibold leading-tight">{tx("sos.title")}</h1>
                <p className="truncate text-sm text-muted">{trip ? [when ? WHEN_LABEL[when] : null, trip.title, city?.name ?? country?.name].filter(Boolean).join(" · ") : tx("sos.noTrip")}</p>
              </div>
            </div>
            <Clocks now={now} homeTz={data?.home.tz ?? null} homeCity={data?.home.city ?? null} localTz={city?.tz ?? null} localCity={city?.name ?? null} />
            <OfflineStatus online={online} data={data} offline={loaded.offline} refreshing={refreshing} onRefresh={() => void refresh(today)} />
            {query.today && <p className="rounded-lg bg-planned-soft px-3 py-2 text-sm">{tx("sos.simulatedDate", { date: query.today })}</p>}
            {data && data.trips.length > 1 && (
              <div className="grid grid-cols-2 gap-2">
                <NativeSelect aria-label={tx("common.trip")} value={trip?.id ?? ""} onChange={(e) => (setTripId(e.target.value), setCityId(null))} triggerClassName="min-h-11">
                  {data.trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </NativeSelect>
                {trip && trip.cities.length > 1 ? (
                  <NativeSelect aria-label={tx("common.city")} value={city?.id ?? ""} onChange={(e) => setCityId(e.target.value)} triggerClassName="min-h-11">
                    {trip.cities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  <span />
                )}
              </div>
            )}
            {data && data.trips.length === 1 && trip && trip.cities.length > 1 && (
              <NativeSelect aria-label={tx("common.city")} value={city?.id ?? ""} onChange={(e) => setCityId(e.target.value)} triggerClassName="min-h-11">
                {trip.cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </header>

          {!data ? (
            <div className="card flex flex-col gap-3 p-5">
              <p className="font-medium">{loaded.error === "signed_out" ? tx("sos.signInToLoad") : tx("sos.notCached")}</p>
              <EmergencyNumbers country={null} />
            </div>
          ) : (
            <>
              <EmergencyNumbers country={country} />
              <MyLocation online={online} onFix={setHere} />
              <StayCard stay={stay} tonight={tonight} />
              <TaxiCard
                key={`${trip?.id}-${city?.id}`}
                targets={targets}
                lang={lang}
                langName={book?.name ?? null}
                phrase={book?.taxi ?? null}
                ai={data.ai}
                online={online}
                onSaved={(id, local, translit) => setLocalEdits((m) => ({ ...m, [id]: { local, translit } }))}
              />
              <EmbassyCard country={country} passportName={passportName} />
              <PrivateSections online={online} trip={trip ? { id: trip.id, start: trip.start, end: trip.end, countryIds: trip.countries.map((c) => c.id) } : null} lang={lang} langName={book?.name ?? null} onOpened={setPrivateOpen} />
              <ContactsCard contacts={data.contacts} />
              <PhrasesCard lang={lang} name={book?.name ?? null} phrases={book?.list ?? []} onShow={(p) => lang && setPhrase({ p, lang })} />
              <NearbyHelp key={stay?.id ?? "none"} online={online} stay={stay} here={here} />
              {trip && <LostPassport key={trip.id} tripId={trip.id} saved={data.checklists[trip.id] ?? {}} country={country} flights={flights} online={online} />}
            </>
          )}
        </div>
        <FullScreenCard open={Boolean(phrase)} onClose={() => setPhrase(null)} title={phrase?.p.english ?? ""}>
          {phrase && (
            <>
              <p lang={phrase.lang} className="font-display text-[clamp(40px,9vw,96px)] font-semibold leading-tight break-words">
                {phrase.p.local}
              </p>
              {phrase.p.translit && <p className="text-xl text-muted">{phrase.p.translit}</p>}
              <p className="text-lg text-muted">{phrase.p.english}</p>
            </>
          )}
        </FullScreenCard>
      </main>
    </ConfirmProvider>
  );
}

/** Home time and local time, side by side. */
export function Clocks({ now, homeTz, homeCity, localTz, localCity }: { now: Date | null; homeTz: string | null; homeCity: string | null; localTz: string | null; localCity: string | null }) {
  if (!now || (!homeTz && !localTz)) return null;
  const same = homeTz && localTz && formatLocalTime(homeTz, now) === formatLocalTime(localTz, now);
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      {homeTz && (
        <span className="rounded-lg border border-border bg-surface px-3 py-1.5">
          <span className="text-muted">{tr("sos.homeClock", { city: homeCity ?? zoneCity(homeTz) })} </span>
          <span className="font-semibold tabular-nums">{formatLocalTime(homeTz, now)}</span>
        </span>
      )}
      {localTz && !same && (
        <span className="rounded-lg border border-border bg-surface px-3 py-1.5">
          <span className="text-muted">{localCity ?? zoneCity(localTz)} </span>
          <span className="font-semibold tabular-nums">{formatLocalTime(localTz, now)}</span>
        </span>
      )}
    </div>
  );
}

function OfflineStatus({ online, data, offline, refreshing, onRefresh }: { online: boolean; data: SosData | null; offline: boolean; refreshing: boolean; onRefresh: () => void }) {
  const t = useTranslations();
  if (!data) return null;
  const when = ago(data.generatedAt);
  return (
    <div className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-sm", !online || offline ? "bg-planned-soft" : "bg-visited-soft")}>
      {!online || offline ? <WifiOff className="size-4 shrink-0" aria-hidden /> : <span className="size-2 shrink-0 rounded-full bg-visited" aria-hidden />}
      <span className="flex-1">{!online || offline ? t("sos.offlineShowing", { when }) : t("sos.offlineReady", { when })}</span>
      {online && (
        <button type="button" onClick={onRefresh} disabled={refreshing} className="inline-flex items-center gap-1 font-medium text-ink/80 hover:text-ink" aria-label={t("common.refresh")}>
          <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
        </button>
      )}
    </div>
  );
}

