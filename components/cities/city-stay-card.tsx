"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import { BedDouble, Check, Copy, ExternalLink, Plus } from "lucide-react";
import { toast } from "sonner";
import type { Booking } from "@/lib/types";
import { bookingFields, nightsBetween } from "@/lib/booking-fields";
import { mapsSearchUrl } from "@/lib/city-page";
import { fmtDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { SectionTitle } from "@/components/common/page-header";
import { BookingDialog } from "@/components/forms/booking-dialog";
import { Button } from "@/components/ui/button";

const when = (iso: string | null) => (iso ? `${fmtDate(iso, "EEE d MMM")}${iso.length >= 16 ? `, ${iso.slice(11, 16)}` : ""}` : tr("cities.detail.noDate"));

function CopyCode({ code }: { code: string }) {
  const t = useTranslations();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(code).then(
          () => {
            setDone(true);
            toast.success(t("cities.stay.codeCopied"));
            window.setTimeout(() => setDone(false), 1500);
          },
          () => toast.error(t("cities.stay.copyFailed")),
        );
      }}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-1.5 text-sm font-medium hover:bg-ink/5"
      aria-label={t("cities.stay.copyCode", { code })}
    >
      <span className="num">{code}</span> {done ? <Check className="size-3.5 text-visited" /> : <Copy className="size-3.5 text-muted" />}
    </button>
  );
}

/**
 * The accommodation booked for this city: name, address, check-in and check-out, nights, code and price.
 * Several bookings (a hotel change) are listed in order. Without one, "Add stay" opens the booking form
 * with the city and its dates filled in.
 */
export function CityStayCard({ stays, draft, baseCurrency }: { stays: Booking[]; draft: Record<string, string | number>; baseCurrency: string }) {
  const t = useTranslations();
  const [dialog, setDialog] = useState<{ booking: Booking | null } | null>(null);
  return (
    <section className="card p-5" aria-labelledby="stay-title" data-testid="stay-card">
      <SectionTitle
        action={
          stays.length ? (
            <Button size="sm" variant="secondary" onClick={() => setDialog({ booking: null })}>
              <Plus /> {t("cities.stay.addStay")}
            </Button>
          ) : null
        }
      >
        <span id="stay-title" className="flex items-center gap-2">
          <BedDouble className="size-5 text-accent" /> {t("cities.stay.title")}
        </span>
      </SectionTitle>
      {stays.length ? (
        <ol className="flex flex-col divide-y divide-border">
          {stays.map((b) => {
            const nights = nightsBetween(b.start_at, b.end_at);
            const address = b.to_label ?? b.from_label;
            return (
              <li key={b.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => setDialog({ booking: b })} className="min-w-0 text-start">
                    <span className="block truncate font-medium hover:underline">{b.title}</span>
                  </button>
                  {b.status === "pending" && <span className="shrink-0 rounded-full bg-planned-soft px-2 py-0.5 text-[11px] font-medium">{t("cities.stay.pending")}</span>}
                </div>
                {address && (
                  <a href={mapsSearchUrl(`${b.title}, ${address}`)} target="_blank" rel="noreferrer" className="flex items-start gap-1.5 text-sm text-muted hover:text-ink">
                    <span className="min-w-0 break-words">{address}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-medium text-accent">
                      {t("cities.stay.openInMaps")} <ExternalLink className="size-3" />
                    </span>
                  </a>
                )}
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  <div>
                    <dt className="text-xs text-muted">{bookingFields(b.type).start.label}</dt>
                    <dd className="num">{when(b.start_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{bookingFields(b.type).end.label}</dt>
                    <dd className="num">{when(b.end_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("cities.stay.length")}</dt>
                    <dd>{nights ? tr("units.nights", { count: nights }) : "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("cities.stay.price")}</dt>
                    <dd className="num">{b.cost != null ? formatMoney(b.cost, b.currency ?? baseCurrency) : "—"}</dd>
                  </div>
                  {b.confirmation_no && (
                    <div className="col-span-2">
                      <dt className="text-xs text-muted">{t("cities.stay.confirmation")}</dt>
                      <dd>
                        <CopyCode code={b.confirmation_no} />
                      </dd>
                    </div>
                  )}
                </dl>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-surface-2 px-4 py-5" data-testid="stay-empty">
          <p className="text-sm text-muted">{t("cities.stay.empty")}</p>
          <Button size="sm" onClick={() => setDialog({ booking: null })}>
            <Plus /> {t("cities.stay.addStay")}
          </Button>
        </div>
      )}
      {dialog && <BookingDialog open onOpenChange={(o) => !o && setDialog(null)} booking={dialog.booking} draft={dialog.booking ? undefined : draft} />}
    </section>
  );
}
