import { getTranslations } from "next-intl/server";
import { Check, Luggage, Plane, ShieldCheck, Wallet } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { intlLocale } from "@/i18n/config";
import { cn } from "@/lib/utils";

/**
 * A drawn version of the dashboard for the landing page: the same tokens and card shapes as the app, filled
 * with a sample trip. Sample data (places, times, amounts) stays in code, never in the message files.
 */
const SAMPLE = {
  city: "Lisbon",
  flag: "🇵🇹",
  start: Date.UTC(2027, 4, 14),
  end: Date.UTC(2027, 4, 21),
  daysToGo: 12,
  plan: [
    { time: "09:30", name: "Alfama", tone: "bg-visited" },
    { time: "13:00", name: "Time Out Market", tone: "bg-planned" },
    { time: "16:30", name: "Belém Tower", tone: "bg-accent" },
    { time: "21:00", name: "Fado in Mouraria", tone: "bg-wishlist" },
  ],
  currency: "EUR",
  spent: 640,
  total: 1400,
  perDay: 108,
  packed: 18,
  packTotal: 24,
};

export async function ProductPreview({ locale, className }: { locale: string; className?: string }) {
  const t = await getTranslations("marketing.landing.preview");
  const lang = intlLocale(locale);
  const money = new Intl.NumberFormat(lang, { style: "currency", currency: SAMPLE.currency, maximumFractionDigits: 0 });
  const dates = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" }).formatRange(SAMPLE.start, SAMPLE.end);
  const spentShare = Math.round((SAMPLE.spent / SAMPLE.total) * 100);

  return (
    <div role="img" aria-label={t("label", { app: APP_NAME })} className={cn("relative grid gap-4 sm:grid-cols-2", className)}>
      {/* Next stop */}
      <div className="card relative overflow-hidden p-5 sm:col-span-2">
        <div aria-hidden className="absolute -end-10 -top-16 size-56 rounded-full bg-accent-soft" />
        <div aria-hidden className="absolute -bottom-20 end-24 size-40 rounded-full bg-visited-soft" />
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">{t("nextStop")}</p>
            <p className="mt-2 font-display text-[40px] font-semibold leading-none">
              <span className="me-2">{SAMPLE.flag}</span>
              {SAMPLE.city}
            </p>
            <p className="mt-2 text-sm text-muted">{dates}</p>
          </div>
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-ink text-bg">
            <Plane className="size-5" />
          </div>
        </div>
        <p className="relative mt-5 inline-flex rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-ink">{t("daysToGo", { count: SAMPLE.daysToGo })}</p>
      </div>

      {/* Today's plan */}
      <div className="card p-5">
        <p className="eyebrow">{t("todayPlan")}</p>
        <ol className="mt-4 space-y-3">
          {SAMPLE.plan.map((item) => (
            <li key={item.time} className="flex items-center gap-3 text-sm">
              <span className="num w-11 shrink-0 text-muted">{item.time}</span>
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", item.tone)} />
              <span className="truncate font-medium">{item.name}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-4">
        {/* Budget */}
        <div className="card p-5">
          <p className="eyebrow flex items-center gap-1.5">
            <Wallet className="size-3.5" /> {t("budget")}
          </p>
          <p className="num mt-2 text-lg font-semibold">{t("spentOf", { spent: money.format(SAMPLE.spent), total: money.format(SAMPLE.total) })}</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2 ring-1 ring-border">
            <div className="h-full rounded-full bg-visited" style={{ width: `${spentShare}%` }} />
          </div>
          <p className="num mt-2 text-xs text-muted">{t("perDayLeft", { amount: money.format(SAMPLE.perDay) })}</p>
        </div>

        {/* Documents and packing */}
        <div className="card space-y-3 p-5 text-sm">
          <p className="flex items-center gap-2">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-visited-soft text-visited">
              <ShieldCheck className="size-3.5" />
            </span>
            {t("passportOk")}
          </p>
          <p className="flex items-center gap-2">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-planned-soft text-planned">
              <Luggage className="size-3.5" />
            </span>
            <span className="num">{t("packed", { done: SAMPLE.packed, total: SAMPLE.packTotal })}</span>
            <Check className="ms-auto size-4 text-visited" aria-hidden />
          </p>
        </div>
      </div>
    </div>
  );
}
