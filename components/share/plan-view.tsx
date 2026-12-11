import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { ChevronDown } from "lucide-react";
import { MiniRouteMap } from "@/components/trips/mini-route-map";
import { APP_NAME } from "@/lib/config";
import { FooterLanguageSwitcher } from "@/components/i18n/language-switcher";
import type { PlanView } from "@/lib/share-plan";
import { gradientFor } from "@/lib/utils";

/** The public, read-only plan: hero, route, countries and itinerary. Server rendered; folds work without scripts. */
export function PublicPlanView({ view, coverSrc, attribution }: { view: PlanView; coverSrc: string | null; attribution: string | null }) {
  const t = useTranslations();
  const planned = view.countries.filter((c) => c.itinerary.length);
  const big = view.countries.length > 15;
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-10">
      <header className="relative overflow-hidden rounded-[20px] shadow-card" style={{ background: gradientFor(view.title) }}>
        {coverSrc ? <img src={coverSrc} alt="" className="absolute inset-0 size-full object-cover" /> : null}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0.1)_0%,rgb(0_0_0/0.8)_100%)]" />
        <div className="relative flex min-h-[260px] flex-col justify-end gap-4 p-5 text-white sm:min-h-[320px] sm:p-7 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            {view.dates ? (
              <p className="num text-sm font-medium text-white/80">
                {view.dates}
                {view.days ? ` · ${tr("units.days", { count: view.days })}` : ""}
              </p>
            ) : null}
            <h1 className="mt-1 text-[32px] font-semibold leading-[1.05] [overflow-wrap:anywhere] sm:text-[46px]">{view.title}</h1>
            {view.description ? <p className="mt-2 max-w-xl text-[15px] text-white/85">{view.description}</p> : null}
          </div>
          {view.points.length ? (
            <div className="w-full max-w-64 shrink-0 overflow-hidden rounded-xl ring-1 ring-white/25">
              <MiniRouteMap points={view.points} wholeWorld={big} />
            </div>
          ) : null}
        </div>
      </header>
      {attribution ? <p className="-mt-6 text-end text-[11px] text-muted">{attribution}</p> : null}

      {view.countries.length > 0 && (
        <section aria-labelledby="plan-route">
          <h2 id="plan-route" className="mb-3 text-xl font-semibold">
            {t("common.route")} <span className="num text-sm font-normal text-muted">{tr("units.countries", { count: view.countries.length })}</span>
          </h2>
          <ol className="grid gap-3 sm:grid-cols-2">
            {view.countries.map((c, i) => (
              <li key={i} className="card flex gap-3 p-4 [contain-intrinsic-size:auto_96px] [content-visibility:auto]">
                <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-bg">{i + 1}</span>
                <div className="min-w-0">
                  <h3 className="font-medium">
                    <span aria-hidden>{c.flag}</span> {c.name}
                  </h3>
                  <p className="num text-xs text-muted">{[c.dates, c.days ? tr("units.days", { count: c.days }) : null].filter(Boolean).join(" · ")}</p>
                  {c.cities.length > 0 && (
                    <ul className="mt-2 flex flex-col gap-0.5 text-sm">
                      {c.cities.map((city, x) => (
                        <li key={x} className="flex flex-wrap justify-between gap-x-3">
                          <span>{city.name}</span>
                          {city.dates ? <span className="num text-xs text-muted">{city.dates}</span> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {planned.length > 0 && (
        <section aria-labelledby="plan-days">
          <h2 id="plan-days" className="mb-3 text-xl font-semibold">
            {t("common.itinerary")}
          </h2>
          <div className="flex flex-col gap-2">
            {planned.map((c, i) => (
              <details key={i} open={i === 0} className="card group p-4">
                <summary className="flex cursor-pointer list-none items-center gap-2 font-medium">
                  <ChevronDown className="size-4 -rotate-90 text-muted transition-transform group-open:rotate-0" />
                  <span aria-hidden>{c.flag}</span> {c.name}
                  <span className="num ms-auto text-xs font-normal text-muted">{tr("units.days", { count: c.itinerary.length })}</span>
                </summary>
                <ol className="mt-3 flex flex-col gap-4">
                  {c.itinerary.map((d, x) => (
                    <li key={x}>
                      <h3 className="text-sm font-semibold">
                        {d.title}
                        <span className="num ms-2 text-xs font-normal text-muted">{[d.date, d.city].filter(Boolean).join(" · ")}</span>
                      </h3>
                      <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                        {d.stops.map((s, y) => (
                          <li key={y} className="flex gap-3">
                            <span className="num w-11 shrink-0 text-muted">{s.time ?? ""}</span>
                            <span className="min-w-0 [overflow-wrap:anywhere]">{s.title}</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              </details>
            ))}
          </div>
        </section>
      )}

      <footer className="flex flex-col items-center gap-2 pb-6 text-center text-xs text-muted">
        <span>{t("share.sharedFrom", { app: APP_NAME })}</span>
        <FooterLanguageSwitcher />
      </footer>
    </main>
  );
}
