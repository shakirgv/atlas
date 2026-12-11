"use client";
import { useTranslations } from "next-intl";
import { countryTabHref } from "@/lib/country-tabs";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { getCountry } from "@/lib/countries";
import { cardsLabel, mergeCountryInfo, tapWaterLabel, type InfoOverride } from "@/lib/country-info";
import type { CountryPhrases } from "@/actions/language";
import { Button } from "@/components/ui/button";

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="print-break">
      <dt className="text-[11px] uppercase tracking-wider text-[#61656e]">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm">{value}</dd>
    </div>
  );
}

/** One-page card: stays on a single A4 sheet, so long free text is clamped when printed. */
export function PrintCountryCard({ code, countryId, override, notes, phrases, cities = [] }: { code: string; countryId: string; override: InfoOverride; notes: string | null; phrases: CountryPhrases["languages"]; cities?: { id: string; name: string; lines: { label: string; value: string }[] }[] }) {
  const t = useTranslations();
  const info = getCountry(code);
  const m = mergeCountryInfo(code, override);
  const numbers = [
    { label: t("enums.emergency.general"), value: m.emergency_general.value },
    { label: t("enums.emergency.police"), value: m.emergency_police.value },
    { label: t("enums.emergency.ambulance"), value: m.emergency_ambulance.value },
    { label: t("enums.emergency.fire"), value: m.emergency_fire.value },
  ].filter((n) => n.value);
  const embassy = [m.embassy_name.value, m.embassy_phone.value, m.embassy_emergency_phone.value && t("countries.printCard.embassyEmergency", { phone: m.embassy_emergency_phone.value }), m.embassy_email.value, m.embassy_address.value, m.embassy_url.value].filter(Boolean).join("\n");

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" asChild>
          <Link href={countryTabHref(countryId, "essentials")}>
            <ArrowLeft /> {t("countries.printCard.back")}
          </Link>
        </Button>
        <Button onClick={() => window.print()}>
          <Printer /> {t("common.printOrPdf")}
        </Button>
      </div>
      <article data-testid="country-card" className="rounded-[16px] bg-white p-8 text-[#15181E] shadow-card print:p-0 print:shadow-none sm:p-12">
        <header className="flex items-center gap-4 border-b-2 border-[#15181E] pb-4">
          <span className="text-[56px] leading-none">{info?.flag}</span>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.2em] text-[#61656e]">{t("countries.printCard.heading", { app: APP_NAME })}</p>
            <h1 className="mt-1 text-[40px] font-semibold leading-none">{info?.name ?? code}</h1>
          </div>
        </header>

        <section className="mt-5" aria-label={t("countries.printCard.emergencyNumbers")}>
          <h2 className="text-[11px] uppercase tracking-wider text-[#61656e]">{t("countries.essentials.emergency")}</h2>
          {numbers.length ? (
            <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {numbers.map((n) => (
                <li key={n.label} className="rounded-xl border-2 border-[#15181E] px-3 py-2">
                  <p className="text-xs text-[#61656e]">{n.label}</p>
                  <p className="num font-display text-[34px] font-semibold leading-none">{n.value}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-[#61656e]">{t("countries.printCard.noNumbers")}</p>
          )}
        </section>

        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[#E7E1D6] pt-5 sm:grid-cols-3">
          <Fact label={t("countries.essentials.plugTypes")} value={m.plugs.value?.join(", ")} />
          <Fact label={t("countries.essentials.voltage")} value={[m.voltage.value, m.frequency.value].filter(Boolean).join(" · ")} />
          <Fact label={t("countries.essentials.drivingSide")} value={m.driving ? `Drive on the ${m.driving}` : null} />
          <Fact label={t("countries.detail.callingCode")} value={info?.idd} />
          <Fact label={t("common.currency")} value={info?.currencies.map((c) => c.code).join(", ")} />
          <Fact label={t("countries.essentials.tapWater")} value={tapWaterLabel(m.tap_water.value)} />
          <Fact label={t("countries.detail.languages")} value={info?.languages.slice(0, 4).join(", ")} />
        </dl>

        <dl className="mt-5 grid gap-4 border-t border-[#E7E1D6] pt-5 sm:grid-cols-2 print:grid-cols-2">
          <Fact label={t("countries.essentials.embassy")} value={embassy || null} />
          <Fact label={t("countries.essentials.tipping")} value={m.tipping.value} />
          <Fact
            label={t("countries.essentials.payments")}
            value={[cardsLabel(m.payments_cards.value) && t("countries.printCard.paymentsCards", { value: cardsLabel(m.payments_cards.value)! }), m.payments_networks.value, m.payments_cash.value, m.payments_atm.value, m.payments_cash_currency.value && t("countries.printCard.paymentsBring", { value: m.payments_cash_currency.value })].filter(Boolean).join("\n") || null}
          />
        </dl>

        {phrases.some((g) => g.phrasebook.length) && (
          <section className="print-break mt-5 border-t border-[#E7E1D6] pt-5" aria-label={t("countries.essentials.phrasebook")}>
            <h2 className="text-[11px] uppercase tracking-wider text-[#61656e]">{t("countries.essentials.phrasebook")}</h2>
            {phrases
              .filter((g) => g.phrasebook.length)
              .map((g) => (
                <div key={g.code} className="mt-2">
                  {phrases.length > 1 && <h3 className="text-sm font-semibold">{g.name}</h3>}
                  <table className="mt-1 w-full text-sm">
                    <tbody>
                      {g.phrasebook.map((p) => (
                        <tr key={p.id} className="border-b border-[#E7E1D6] last:border-0">
                          <td className="py-1 pr-3 text-[#61656e]">{p.english}</td>
                          <td lang={p.language} className="py-1 pr-3 font-medium">
                            {p.local_text}
                          </td>
                          <td className="py-1 text-[#61656e]">{p.transliteration}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </section>
        )}

        {cities.length > 0 && (
          <section className="mt-5 border-t border-[#E7E1D6] pt-5" aria-label={t("countries.tabs.cities")}>
            <h2 className="text-[11px] uppercase tracking-wider text-[#61656e]">{t("countries.tabs.cities")}</h2>
            {cities.map((c) => (
              <div key={c.id} className="print-break mt-2">
                <h3 className="text-sm font-semibold">{c.name}</h3>
                <dl className="mt-1 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-sm">
                  {c.lines.map((l) => (
                    <div key={l.label} className="contents">
                      <dt className="text-[#61656e]">{l.label}</dt>
                      <dd className="whitespace-pre-wrap break-words">{l.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </section>
        )}

        {notes && (
          <section className="mt-5 border-t border-[#E7E1D6] pt-5" aria-label={t("countries.tabs.notes")}>
            <h2 className="text-[11px] uppercase tracking-wider text-[#61656e]">{t("countries.tabs.notes")}</h2>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm print:line-clamp-[16]">{notes}</p>
          </section>
        )}

        <p className="mt-5 text-[11px] text-[#61656e]">{t("countries.essentials.disclaimer")}</p>
      </article>
    </div>
  );
}
