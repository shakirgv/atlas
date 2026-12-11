"use client";
import { useTranslations } from "next-intl";
import { compareText } from "@/lib/format";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Loader2, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { lookupTimezone, saveIdentityField, updateHome } from "@/actions/settings";
import { COUNTRIES, countryFlag, countryName } from "@/lib/countries";
import { browserTimeZone, formatLocalTime } from "@/lib/timezones";
import type { Settings } from "@/lib/types";
import { useGeocode } from "@/hooks/use-geocode";
import { MoreDetails, SubmitButton } from "@/components/forms/form-bits";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { autosave, BlurField, SELECT_W, SettingRow } from "./ui";

/**
 * Settings → Home & passport. Home city, coordinates and time zone are checked together, so they keep
 * one Save. Passport country saves when picked; birth date when you leave the field.
 */
export function HomeSection({ settings }: { settings: Settings | null }) {
  const tx = useTranslations();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [city, setCity] = useState(settings?.home_city ?? "");
  const [lat, setLat] = useState(settings?.home_lat != null ? String(settings.home_lat) : "");
  const [lng, setLng] = useState(settings?.home_lng != null ? String(settings.home_lng) : "");
  const [tz, setTz] = useState(settings?.home_timezone ?? "");
  const [passport, setPassport] = useState(settings?.passport_country?.trim() ?? "");
  const [lookingUp, startLookup] = useTransition();
  const { results, loading } = useGeocode(query, { layer: "city", enabled: focused });
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setNow(new Date()), 0);
    return () => clearTimeout(t);
  }, []);

  // Fixed locale: the default collation differs between server and browser, which breaks hydration.
  const countries = useMemo(() => [...COUNTRIES].sort((a, b) => compareText(countryName(a.cca2), countryName(b.cca2))), []);

  const pick = (r: { name: string; label: string; lat: number; lng: number }) => {
    setCity(r.label.split(",").slice(0, 2).join(",").trim() || r.name);
    setLat(r.lat.toFixed(4));
    setLng(r.lng.toFixed(4));
    setQuery("");
    setFocused(false);
    startLookup(async () => {
      const res = await lookupTimezone(r.lat, r.lng);
      if (res.ok && res.data.timezone) setTz(res.data.timezone);
    });
  };

  const saveHome = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await updateHome({ home_city: city, home_lat: lat, home_lng: lng, home_timezone: tz, passport_country: passport, birth_date: undefined });
      if (!res.ok) return void toast.error(res.error);
      if (res.data.timezone) setTz(res.data.timezone);
      toast.success(tx("settings.saved"));
    });
  };

  return (
    <>
      <SettingRow id="s-home-city" full label={tx("settings.home.homeCity")} hint={city ? [tx("settings.homeSection.current", { city }), tz, tz && now ? tx("settings.homeSection.homeTimeNow", { time: formatLocalTime(tz, now) }) : null].filter(Boolean).join(" · ") : tx("settings.home.searchHint")}>
        <form onSubmit={saveHome} className="flex flex-col gap-3">
          <div className="relative max-w-[480px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input
              id="home-search"
              aria-label={tx("settings.homeSection.searchHomeCity")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 150)}
              placeholder={city || tx("settings.home.searchPlaceholder")}
              className="pl-9"
              autoComplete="off"
              role="combobox"
              aria-expanded={focused && results.length > 0}
              aria-controls="home-results"
            />
            {loading && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
            {focused && results.length > 0 && (
              <ul id="home-results" role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg">
                {results.slice(0, 8).map((r) => (
                  <li key={r.id} role="option" aria-selected={false}>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-ink/5">
                      <MapPin className="size-4 shrink-0 text-accent" />
                      <span className="truncate">{r.label}</span>
                      {r.countryCode && <span className="ml-auto">{countryFlag(r.countryCode)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <MoreDetails label={tx("settings.home.editDetails")}>
            <Field label={tx("settings.homeFields.name")} htmlFor="home-name">
              <Input id="home-name" value={city} onChange={(e) => setCity(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tx("settings.homeFields.latitude")} htmlFor="home-lat">
                <Input id="home-lat" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
              </Field>
              <Field label={tx("settings.homeFields.longitude")} htmlFor="home-lng">
                <Input id="home-lng" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} />
              </Field>
            </div>
            <Field label={tx("settings.homeFields.timeZone")} htmlFor="home-tz" hint={now ? tx("settings.homeSection.tzHintDevice", { tz: browserTimeZone() }) : tx("settings.homeSection.tzHint")}>
              <div className="relative">
                <Input id="home-tz" value={tz} onChange={(e) => setTz(e.target.value)} placeholder="Asia/Baku" />
                {lookingUp && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted" />}
              </div>
            </Field>
          </MoreDetails>
          <div>
            <SubmitButton pending={pending}>{tx("settings.homeFields.saveHome")}</SubmitButton>
          </div>
        </form>
      </SettingRow>
      <SettingRow id="s-passport" label={tx("settings.home.passportCountry")} htmlFor="passport" hint={tx("settings.home.passportHint")}>
        <NativeSelect
          id="passport"
          value={passport}
          className={SELECT_W}
          onChange={(e) => {
            const before = passport;
            const next = e.target.value;
            setPassport(next);
            void autosave(
              () => saveIdentityField({ passport_country: next || null }),
              async () => {
                setPassport(before);
                await saveIdentityField({ passport_country: before || null });
              },
            ).then((ok) => !ok && setPassport(before));
          }}
        >
          <option value="">{tx("settings.homeFields.notSet")}</option>
          {countries.map((c) => (
            <option key={c.cca2} value={c.cca2}>
              {c.flag} {countryName(c.cca2)}
            </option>
          ))}
        </NativeSelect>
      </SettingRow>
      <SettingRow id="s-birth-date" label={tx("settings.home.birthDate")} htmlFor="birth-date" hint={tx("settings.home.birthDateHint")}>
        <BlurField id="birth-date" type="date" value={settings?.birth_date ?? ""} className="w-full sm:w-[200px]" validate={(v) => (v && v > new Date().toISOString().slice(0, 10) ? tx("settings.homeFields.birthFuture") : null)} onCommit={(v) => saveIdentityField({ birth_date: v || null })} />
      </SettingRow>
    </>
  );
}
