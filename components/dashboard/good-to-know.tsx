import { useTranslations } from "next-intl";
import { fmtNumber } from "@/lib/format";
import { Banknote, Languages, Phone, Plug, Sunrise, Sunset, type LucideIcon } from "lucide-react";
import { telHref } from "@/lib/country-info";
import { fmtDate } from "@/lib/dates";
import type { GoodToKnow } from "@/lib/good-to-know";

const rateText = (n: number) => fmtNumber(n, n >= 100 ? 0 : n >= 1 ? 2 : 4);

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  );
}

/** Practical facts about the destination's country. A field with no data is left out. */
export function GoodToKnowBlock({ info }: { info: GoodToKnow }) {
  const t = useTranslations();
  const power = [info.plugs.length ? t("dashboard.goodToKnow.plug", { types: info.plugs.join(", ") }) : null, info.voltage].filter(Boolean).join(" · ");
  if (!info.money && !power && !info.language && !info.emergency.length && !info.sun) return null;
  return (
    <div className="flex flex-col gap-2.5 border-t border-border pt-3 text-sm">
      <h3 className="eyebrow !font-sans">{t("dashboard.goodToKnow.title")}</h3>
      <dl className="flex flex-col gap-2.5">
        {info.money && (
          <Row icon={Banknote} label={t("common.currency")}>
            <span className="num">{info.money.rate ? `1 ${info.money.home} ≈ ${rateText(info.money.rate)} ${info.money.code}` : t("dashboard.goodToKnow.rateUnavailable", { currency: info.money.code })}</span>
          </Row>
        )}
        {power && (
          <Row icon={Plug} label={t("dashboard.goodToKnow.power")}>
            {power}
          </Row>
        )}
        {(info.language || info.phrases.length > 0) && (
          <Row icon={Languages} label={t("dashboard.goodToKnow.language")}>
            {info.language}
            {info.phrases.length > 0 && (
              <ul className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1.5">
                {info.phrases.map((p) => (
                  <li key={p.english} className="min-w-0 break-words leading-tight">
                    <span className="block text-xs text-muted">{p.english}</span>
                    <span className="block text-[13px] font-medium">{p.local}</span>
                    {p.say && <span className="block text-xs text-muted">{p.say}</span>}
                  </li>
                ))}
              </ul>
            )}
          </Row>
        )}
        {info.emergency.length > 0 && (
          <Row icon={Phone} label={t("dashboard.goodToKnow.emergencyNumbers")}>
            <ul className="flex flex-wrap gap-x-3 gap-y-0.5">
              {info.emergency.map((e) => (
                <li key={e.label}>
                  <span className="text-muted">{e.label} </span>
                  <a href={telHref(e.number) ?? undefined} className="num font-medium hover:text-accent">
                    {e.number}
                  </a>
                </li>
              ))}
            </ul>
          </Row>
        )}
        {info.sun && (
          <Row icon={Sunrise} label={t("dashboard.goodToKnow.sun")}>
            <span className="num inline-flex flex-wrap items-center gap-x-2">
              <span>{t("dashboard.goodToKnow.sunrise", { time: info.sun.sunrise })}</span>
              <span className="inline-flex items-center gap-1">
                <Sunset className="size-3.5 text-muted" aria-hidden /> {t("dashboard.goodToKnow.sunset", { time: info.sun.sunset })}
              </span>
            </span>
            <span className="block text-xs text-muted">{t("dashboard.goodToKnow.onDate", { date: fmtDate(info.sun.date, "dd MMM") })}</span>
          </Row>
        )}
      </dl>
    </div>
  );
}
