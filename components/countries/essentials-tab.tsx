"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Car, Clock, Coins, CreditCard, ExternalLink, Info, Landmark, Loader2, NotebookPen, Pencil, Phone, Plug, Plus, Printer, Siren, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { saveCountryInfo, type CountryInfoPatch } from "@/actions/country-info";
import { getCountry } from "@/lib/countries";
import { EXTRAS_REVIEWED } from "@/lib/country-extras";
import { cardsLabel, contactProblem, isEmail, mailHref, mergeCountryInfo, parsePlugs, safeUrl, tapWaterLabel, telHref, type InfoOverride, type InfoTextField, type Merged } from "@/lib/country-info";
import { fmtDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { CountryPhraseList } from "@/components/language/country-phrases";
import { CountryPhrasebook } from "@/components/language/country-phrasebook";
import { formatHourDiff, formatLocalTime, offsetMinutesAt, zoneCity } from "@/lib/timezones";
import { Markdown } from "@/components/common/markdown";
import { notesPreview } from "@/lib/country-notes";

export function EditedDot({ edited }: { edited: boolean }) {
  const t = useTranslations();
  if (!edited) return null;
  return (
    <span title={t("countries.essentials.editedByYou")} className="inline-flex size-1.5 shrink-0 rounded-full bg-accent">
      <span className="sr-only">{t("countries.essentials.editedByYou")}</span>
    </span>
  );
}

export function SectionCard({ icon: Icon, title, children, className }: { icon: typeof Plug; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("card flex flex-col gap-3 p-5", className)} aria-label={title}>
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Icon className="size-5 text-accent" /> {title}
      </h2>
      {children}
    </section>
  );
}

/** One fact with inline editing. Empty shows "Add"; clearing an edit restores the baseline. */
export function EditableValue({
  label,
  merged,
  onSave,
  multiline,
  placeholder,
  render,
  toDraft,
  saving,
  validate,
}: {
  label: string;
  merged: Merged<string> | Merged<string[]>;
  onSave: (draft: string) => void;
  multiline?: boolean;
  placeholder?: string;
  render?: (value: string) => React.ReactNode;
  toDraft?: (value: string) => string;
  saving: boolean;
  /** Checked on save: a message keeps the field open and nothing is saved. */
  validate?: (draft: string) => string | null;
}) {
  const t = useTranslations();
  const current = Array.isArray(merged.value) ? merged.value.join(", ") : (merged.value ?? "");
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const problem = validate?.(draft) ?? null;
    setError(problem);
    if (problem) return;
    if (draft.trim() !== current) onSave(draft);
    setDraft(null);
  };
  if (draft !== null) {
    const shared = {
      autoFocus: true,
      value: draft,
      placeholder,
      "aria-label": label,
      "aria-invalid": error ? true : undefined,
      onBlur: commit,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    };
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        {multiline ? <Textarea rows={4} {...shared} /> : <Input {...shared} onKeyDown={(e) => e.key === "Escape" && (setDraft(null), setError(null))} />}
        {error && (
          <p role="alert" className="mt-1 text-xs text-danger">
            {error}
          </p>
        )}
      </form>
    );
  }
  if (!current) {
    return (
      <button type="button" onClick={() => setDraft("")} className="inline-flex min-h-9 items-center gap-1 self-start rounded-lg text-sm font-medium text-accent">
        <Plus className="size-3.5" /> {t("common.add")}
        <span className="sr-only">{label}</span>
      </button>
    );
  }
  return (
    <span className="flex min-w-0 items-start gap-1.5">
      <span className="min-w-0 whitespace-pre-wrap break-words text-sm">{render ? render(current) : current}</span>
      <EditedDot edited={merged.edited} />
      <button type="button" onClick={() => setDraft(toDraft ? toDraft(current) : current)} className="-my-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-ink/5" aria-label={t("countries.editDialog.title", { name: label.toLowerCase() })}>
        {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Pencil className="size-3.5" />}
      </button>
    </span>
  );
}

/** Read-only start of the country notes. They are edited in one place, the Notes tab. */
export function NotesPreview({ notes, onEdit, lines = 6 }: { notes: string | null; onEdit: () => void; lines?: number }) {
  const t = useTranslations();
  const { text, more } = notesPreview(notes, lines);
  return (
    <div className="flex flex-col gap-2">
      {text ? (
        <div className="relative">
          <Markdown className="text-sm">{text}</Markdown>
          {more && <span className="text-sm text-muted">…</span>}
        </div>
      ) : (
        <p className="text-sm text-muted">{t("countries.essentials.noNotes")}</p>
      )}
      <button type="button" onClick={onEdit} className="inline-flex min-h-9 items-center gap-1 self-start text-sm font-medium text-accent">
        <Pencil className="size-3.5" /> {text ? t("countries.essentials.editInNotes") : t("countries.essentials.writeInNotes")}
      </button>
    </div>
  );
}

function ContactLink({ href, text }: { href: string | null; text: string }) {
  return href ? (
    <a href={href} className="font-medium text-accent">
      {text}
    </a>
  ) : (
    <>{text}</>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-t border-border pt-2.5 first:border-t-0 first:pt-0">
      <span className="text-xs text-muted">{label}</span>
      {children}
    </div>
  );
}

export type ZoneInfo = { cities: { name: string; tz: string | null }[]; countryTz: string | null; homeTz: string | null; homeName: string };

/** Each zone the stay's cities use, its difference from home and the time there now. */
function TimeZoneCard({ zones }: { zones: ZoneInfo }) {
  const t = useTranslations();
  // The clock starts after mount, so the server and the browser render the same first frame.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);
  const byZone = new Map<string, string[]>();
  for (const c of zones.cities) if (c.tz) byZone.set(c.tz, [...(byZone.get(c.tz) ?? []), c.name]);
  if (!byZone.size && zones.countryTz) byZone.set(zones.countryTz, []);
  return (
    <SectionCard icon={Clock} title={t("countries.essentials.timeZone")}>
      {byZone.size ? (
        [...byZone.entries()].map(([tz, names]) => {
          const diff = zones.homeTz ? (offsetMinutesAt(tz, now ?? undefined) - offsetMinutesAt(zones.homeTz, now ?? undefined)) / 60 : null;
          return (
            <Row key={tz} label={names.length ? names.join(", ") : zoneCity(tz)}>
              <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span>
                  {t("countries.essentials.zoneTime", { city: zoneCity(tz) })}{diff !== null && <span className="text-muted"> · {diff === 0 ? t("countries.essentials.sameAsHome", { home: zones.homeName }) : t("countries.detail.diffFromHome", { diff: formatHourDiff(diff), home: zones.homeName })}</span>}
                </span>
                <span className="num font-display text-lg font-semibold" aria-label={t("countries.essentials.localTimeIn", { city: zoneCity(tz) })}>
                  {now ? formatLocalTime(tz, now) : "--:--"}
                </span>
              </span>
            </Row>
          );
        })
      ) : (
        <p className="text-sm text-muted">{t("countries.essentials.noZone")}</p>
      )}
    </SectionCard>
  );
}

const EMERGENCY: { field: InfoTextField; label: string }[] = [
  { field: "emergency_general", get label() { return tr("enums.emergency.general"); } },
  { field: "emergency_police", get label() { return tr("enums.emergency.police"); } },
  { field: "emergency_ambulance", get label() { return tr("enums.emergency.ambulance"); } },
  { field: "emergency_fire", get label() { return tr("enums.emergency.fire"); } },
];

/** Country tab "Essentials": bundled facts, world-countries data and my own edits on one screen. */
export function EssentialsTab({ code, countryId, override, notes, onEditNotes, zones }: { code: string; countryId: string; override: InfoOverride; notes: string | null; onEditNotes: () => void; zones: ZoneInfo }) {
  const t = useTranslations();
  const info = getCountry(code);
  const [own, setOwn] = useState<InfoOverride>(override);
  const [pending, start] = useTransition();
  const merged = mergeCountryInfo(code, own);

  const save = (patch: CountryInfoPatch) => {
    const before = own;
    setOwn({ ...own, ...(patch as object) });
    start(async () => {
      const res = await saveCountryInfo(code, patch);
      if (!res.ok) {
        toast.error(res.error);
        setOwn(before);
      }
    });
  };
  const field = (name: InfoTextField, label: string, opts?: { multiline?: boolean; placeholder?: string; render?: (v: string) => React.ReactNode; validate?: (v: string) => string | null }) => (
    <EditableValue label={label} merged={merged[name]} saving={pending} onSave={(v) => save({ [name]: v })} {...opts} />
  );
  const reviewed = fmtDate(`${EXTRAS_REVIEWED}-01`, "MMMM yyyy");
  const emergency = EMERGENCY.filter((e) => merged[e.field].value);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 rounded-xl bg-planned-soft px-3 py-2 text-sm text-ink">
          <Info className="mt-0.5 size-4 shrink-0 text-[#b57a14] dark:text-planned" />
          <span>{t("countries.essentials.disclaimerDated", { date: reviewed })}</span>
        </p>
        <Button variant="secondary" asChild className="shrink-0">
          <Link href={`/countries/${countryId}/card`}>
            <Printer /> {t("common.printOrPdf")}
          </Link>
        </Button>
      </div>

      {/* Masonry: short cards such as Power fill the gaps under long ones. */}
      <div className="columns-1 gap-5 md:columns-2 lg:columns-3 [&>*]:mb-5 [&>*]:break-inside-avoid">
        <SectionCard icon={Siren} title={t("countries.essentials.emergency")}>
          {emergency.length > 0 && (
            <ul className="grid grid-cols-2 gap-2">
              {emergency.map((e) => {
                const value = merged[e.field].value!;
                const href = telHref(value);
                return (
                  <li key={e.field}>
                    <a href={href ?? undefined} className="flex min-h-14 flex-col justify-center rounded-xl bg-danger-soft px-3 py-2 hover:bg-danger/15">
                      <span className="flex items-center gap-1.5 text-xs text-muted">
                        {e.label} <EditedDot edited={merged[e.field].edited} />
                      </span>
                      <span className="num flex items-center gap-1.5 font-display text-2xl font-semibold leading-tight">
                        <Phone className="size-4 text-danger" /> {value}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
          <details className="group text-sm">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden /> {emergency.length ? t("countries.essentials.editNumbers") : t("countries.essentials.addNumbers")}
            </summary>
            <div className="mt-2 flex flex-col gap-2.5">
              {EMERGENCY.map((e) => (
                <Row key={e.field} label={e.label}>
                  {field(e.field, `${e.label} number`, { placeholder: "e.g. 112" })}
                </Row>
              ))}
            </div>
          </details>
        </SectionCard>

        <TimeZoneCard zones={zones} />

        <CountryPhrasebook cca2={code} />

        <CountryPhraseList cca2={code} kind="emergency" />

        <SectionCard icon={Plug} title={t("countries.essentials.power")}>
          <Row label={t("countries.essentials.plugTypes")}>
            <EditableValue
              label={t("countries.essentials.plugTypes")}
              merged={merged.plugs}
              saving={pending}
              placeholder="e.g. A, B"
              onSave={(v) => save({ plugs: parsePlugs(v) })}
              render={(v) => (
                <span className="flex flex-wrap gap-1">
                  {v.split(", ").map((p) => (
                    <span key={p} className="num grid size-7 place-items-center rounded-lg bg-surface-2 text-sm font-semibold ring-1 ring-border">
                      {p}
                    </span>
                  ))}
                </span>
              )}
            />
          </Row>
          <Row label={t("countries.essentials.voltage")}>{field("voltage", t("countries.essentials.voltage"), { placeholder: "e.g. 230 V" })}</Row>
          <Row label={t("countries.essentials.frequency")}>{field("frequency", t("countries.essentials.frequency"), { placeholder: t("countries.essentials.frequencyPlaceholder") })}</Row>
        </SectionCard>

        <SectionCard icon={Coins} title={t("countries.essentials.money")}>
          <Row label={t("common.currency")}>
            <span className="text-sm">{info?.currencies.map((c) => `${c.name} (${c.code}${c.symbol ? ` · ${c.symbol}` : ""})`).join(", ") || t("common.unknown")}</span>
          </Row>
          <Row label={t("countries.essentials.tipping")}>{field("tipping", t("countries.essentials.tipping"), { multiline: true })}</Row>
        </SectionCard>

        <SectionCard icon={CreditCard} title={t("countries.essentials.payments")}>
          <Row label={t("countries.essentials.cardsAccepted")}>{field("payments_cards", t("countries.essentials.cardsAccepted"), { placeholder: t("countries.essentials.cardsPlaceholder"), render: (v) => cardsLabel(v) })}</Row>
          <Row label={t("countries.essentials.cardNetworks")}>{field("payments_networks", t("countries.essentials.cardNetworks"), { multiline: true, placeholder: t("countries.essentials.cardNetworksPlaceholder") })}</Row>
          <Row label={t("countries.essentials.cash")}>{field("payments_cash", t("countries.essentials.cash"), { multiline: true, placeholder: t("countries.essentials.cashPlaceholder") })}</Row>
          <Row label={t("countries.essentials.atms")}>{field("payments_atm", "ATMs", { multiline: true, placeholder: t("countries.essentials.atmsPlaceholder") })}</Row>
          <Row label={t("countries.essentials.cashToBring")}>{field("payments_cash_currency", t("countries.essentials.cashToBring"), { placeholder: t("countries.essentials.cashToBringPlaceholder") })}</Row>
        </SectionCard>

        <SectionCard icon={Phone} title={t("countries.essentials.communication")}>
          <Row label={t("countries.detail.callingCode")}>
            <span className="num text-sm">{info?.idd ?? t("common.unknown")}</span>
          </Row>
          <Row label={t("countries.detail.languages")}>
            <span className="text-sm">{info?.languages.join(", ") || t("common.unknown")}</span>
          </Row>
          <Row label={t("countries.essentials.simTips")}>{field("sim_tips", "SIM tips", { multiline: true, placeholder: t("countries.essentials.simPlaceholder") })}</Row>
        </SectionCard>

        <SectionCard icon={Car} title={t("countries.essentials.gettingAround")}>
          <Row label={t("countries.essentials.drivingSide")}>
            <span className="text-sm">{merged.driving ? t("countries.essentialsTab.drive", { driving: merged.driving }) : t("common.unknown")}</span>
          </Row>
          <Row label={t("countries.essentials.tapWater")}>{field("tap_water", t("countries.essentials.tapWater"), { render: (v) => tapWaterLabel(v) })}</Row>
        </SectionCard>

        <SectionCard icon={Landmark} title={t("countries.essentials.embassy")}>
          <p className="text-xs text-muted">{t("countries.essentials.embassyHint")}</p>
          <Row label={t("common.name")}>{field("embassy_name", t("countries.essentials.embassyName"))}</Row>
          <Row label={t("countries.essentials.phone")}>
            {field("embassy_phone", t("countries.essentials.embassyPhone"), { placeholder: "+7 495 000 00 00", validate: (v) => contactProblem("phone", v), render: (v) => <ContactLink href={telHref(v)} text={v} /> })}
          </Row>
          <Row label={t("countries.essentials.emergencyPhone")}>
            {field("embassy_emergency_phone", t("countries.essentials.embassyEmergencyPhone"), { placeholder: t("countries.essentials.emergencyPhonePlaceholder"), validate: (v) => contactProblem("phone", v), render: (v) => <ContactLink href={telHref(v)} text={v} /> })}
          </Row>
          <Row label={t("countries.essentials.email")}>
            <EditableValue
              label={t("countries.essentials.embassyEmail")}
              merged={merged.embassy_email}
              saving={pending}
              placeholder="consul@example.com"
              validate={(v) => contactProblem("email", v)}
              // An email saved in the phone field before is cleared once it has a field of its own.
              onSave={(v) => save({ embassy_email: v, ...(own?.embassy_phone && isEmail(own.embassy_phone) ? { embassy_phone: null } : {}) })}
              render={(v) => <ContactLink href={mailHref(v)} text={v} />}
            />
          </Row>
          <Row label={t("common.address")}>{field("embassy_address", t("countries.essentials.embassyAddress"), { multiline: true })}</Row>
          <Row label={t("common.website")}>
            {field("embassy_url", t("countries.essentials.embassyWebsite"), {
              placeholder: "https://",
              validate: (v) => contactProblem("url", v),
              render: (v) => {
                const href = safeUrl(v);
                return href ? (
                  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-accent">
                    {t("countries.essentials.openWebsite")} <ExternalLink className="size-3.5" />
                  </a>
                ) : (
                  v
                );
              },
            })}
          </Row>
        </SectionCard>

      </div>

      <SectionCard icon={NotebookPen} title={t("countries.essentials.myNotes")}>
        <NotesPreview notes={notes} onEdit={onEditNotes} />
      </SectionCard>
    </div>
  );
}
