"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { moneyLocale, monthNames } from "@/lib/format";
import Link from "next/link";
import { ArrowRightLeft, Camera, CloudSun, Luggage, Ticket, Wallet } from "lucide-react";
import { SectionTitle } from "@/components/common/page-header";
import { Progress, Skeleton } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";
import { useClimate } from "@/hooks/use-climate";
import { climateKey, VERDICT_META, verdictForMonth } from "@/lib/climate";
import { fmtDate } from "@/lib/dates";
import type { MemoryVM } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import { Emoji } from "@/components/common/emoji";

function Widget({ id, title, icon: Icon, href, linkLabel, children }: { id: string; title: string; icon: typeof Wallet; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5" aria-labelledby={id}>
      <SectionTitle
        action={
          href ? (
            <Link href={href} className="text-sm font-medium text-accent">
              {linkLabel ?? tr("common.open")}
            </Link>
          ) : undefined
        }
      >
        <span id={id} className="flex items-center gap-2">
          <Icon className="size-5 shrink-0 text-accent" /> {title}
        </span>
      </SectionTitle>
      {children}
    </section>
  );
}

export function BudgetWidget({ tripId, total, spent, planned, onSetTotal }: { tripId: string; total: number; spent: number; planned: number; onSetTotal: () => void }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const money = (n: number) => formatMoney(n, ws.baseCurrency);
  const share = total ? (spent / total) * 100 : 0;
  return (
    <Widget id="budget-title" title={t("common.budget")} icon={Wallet} href={`/trips/${tripId}?tab=budget`}>
      {total || spent || planned ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="num font-display text-[28px] font-semibold">{money(spent)}</span>
            <span className="num text-sm text-muted">{total ? t("trips.overview.budgetOf", { total: money(total) }) : "spent"}</span>
          </div>
          {total > 0 && <Progress value={share} color={share > 100 ? "var(--danger)" : "var(--visited)"} />}
          <div className="flex flex-wrap justify-between gap-x-3 text-sm text-muted">
            <span>{t("enums.geoStatus.planned")} {money(planned)}</span>
            {total > 0 && <span>{t("trips.overview.left", { amount: money(total - spent) })}</span>}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted">
          {t.rich("trips.overview.noBudget", {
            total: (c) => (
              <button type="button" className="font-medium text-accent" onClick={onSetTotal}>
                {c}
              </button>
            ),
            expense: (c) => (
              <button type="button" className="font-medium text-accent" onClick={() => ws.openQuickAdd("expense")}>
                {c}
              </button>
            ),
          })}
        </p>
      )}
    </Widget>
  );
}

/** Typical weather for the month of the stay. Says nothing when there is nothing to say. */
export function WeatherWidget({ name, lat, lng, month }: { name: string; lat: number; lng: number; month: number }) {
  const t = useTranslations();
  const { data, loading } = useClimate([{ lat, lng }]);
  const found = data[climateKey(lat, lng)]?.find((m) => m.month === month);
  if (!found && !loading) return null;
  const meta = found ? VERDICT_META[verdictForMonth(found)] : null;
  return (
    <Widget id="weather-title" title={t("trips.overview.weatherTitle", { place: name, month: monthNames()[month - 1]! })} icon={CloudSun}>
      {found && meta ? (
        <>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="num font-display text-[28px] font-semibold">
              {Math.round(found.tmax)}° / {Math.round(found.tmin)}°
            </span>
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <meta.icon className="size-4 text-accent" /> {meta.label}
            </span>
          </p>
          <p className="mt-1 text-xs text-muted">
            {t("trips.overview.wetDays", { count: Math.round(found.wetDays) })}
          </p>
        </>
      ) : (
        <Skeleton className="h-14" />
      )}
    </Widget>
  );
}

export function CurrencyWidget({ base, code, rate, country }: { base: string; code: string; rate: number; country: string }) {
  const t = useTranslations();
  return (
    <Widget id="currency-title" title={t("common.currency")} icon={ArrowRightLeft} href="/budget?tab=cash" linkLabel={t("trips.overview.cash")}>
      <p className="num font-display text-[24px] font-semibold">
        1 {base} ≈ {new Intl.NumberFormat(moneyLocale(), { maximumSignificantDigits: 4 }).format(rate)} {code}
      </p>
      <p className="mt-1 text-xs text-muted">{t("trips.overview.ratesNote", { country })}</p>
    </Widget>
  );
}

export function NextBookingWidget({ tripId, title, when, code }: { tripId: string; title: string; when: string; code: string | null }) {
  const t = useTranslations();
  return (
    <Widget id="booking-title" title={t("trips.overview.nextBooking")} icon={Ticket} href={`/trips/${tripId}?tab=bookings`} linkLabel={t("common.all")}>
      <p className="font-medium">{title}</p>
      <p className="num text-sm text-muted">{when}</p>
      {code ? (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">{t("trips.overview.confirmation")}</span>
          <code className="num select-all rounded-md bg-surface-2 px-2 py-0.5 font-medium ring-1 ring-border [overflow-wrap:anywhere]">{code}</code>
        </p>
      ) : null}
    </Widget>
  );
}

export function PackingWidget({ tripId, packed, total }: { tripId: string; packed: number; total: number }) {
  const t = useTranslations();
  return (
    <Widget id="packing-title" title={t("common.packing")} icon={Luggage} href={`/trips/${tripId}?tab=packing`}>
      {total ? (
        <>
          <p className="num mb-2 text-sm text-muted">
            {t("trips.steps.packing.progress", { packed, total })}
          </p>
          <Progress value={(packed / total) * 100} color="var(--visited)" />
        </>
      ) : (
        <p className="text-sm text-muted">
          {t.rich("trips.overview.noPacking", {
            link: (c) => (
              <Link href={`/trips/${tripId}?tab=packing`} className="font-medium text-accent">
                {c}
              </Link>
            ),
          })}
        </p>
      )}
    </Widget>
  );
}

export function MemoriesWidget({ tripId, memories }: { tripId: string; memories: MemoryVM[] }) {
  const t = useTranslations();
  const ws = useWorkspace();
  return (
    <Widget id="mem-title" title={t("common.memories")} icon={Camera} href={`/trips/${tripId}?tab=memories`} linkLabel={t("common.all")}>
      {memories.length ? (
        <ul className="flex flex-col gap-3">
          {memories.map((m) => (
            <li key={m.id}>
              <Link href={`/trips/${tripId}?tab=memories&focus=${m.id}`} className="flex items-center gap-3 rounded-xl p-1 hover:bg-ink/[0.04]">
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-2 text-xl ring-1 ring-border">
                  {m.photos[0]?.thumb_url ? <img src={m.photos[0].thumb_url} alt="" loading="lazy" className="size-full object-cover" /> : <Emoji emoji={m.mood ?? "📝"} />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{m.title ?? t("common.untitled")}</span>
                  <span className="text-xs text-muted">{fmtDate(m.date)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">
          {t("common.nothingYet")}{" "}
          <button type="button" className="font-medium text-accent" onClick={() => ws.openQuickAdd("memory")}>
            {t("trips.overviewWidgets.writeFirstOne")}
          </button>
          .
        </p>
      )}
    </Widget>
  );
}
