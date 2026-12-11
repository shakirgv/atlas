"use client";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Download, History, Loader2, Sparkles } from "lucide-react";
import { getActivity } from "@/actions/activity";
import { ACTIVITY_CATEGORIES, activityCsv, CATEGORY_LABEL, filterActivity, groupActivity, type ActivityCategory, type ActivityGroup, type ActivityItem } from "@/lib/activity-log";
import { fmtDateTime, fmtClock } from "@/lib/format";
import { epochMs, fmtDate } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { EmptyState, SettingRow, SettingsSection, StatusChip } from "./ui";

const clockOf = (iso: string) => fmtClock(new Date(iso).toTimeString().slice(0, 5));

/** One grouped line: "Passport: Viewed · 8 times between 09:54 and 09:55". */
export function ActivityLine({ g, showCategory }: { g: ActivityGroup; showCategory?: boolean }) {
  const t = useTranslations();
  const e = g.first;
  const sameDay = g.from.slice(0, 10) === g.to.slice(0, 10);
  return (
    <li className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
      <span className="min-w-0">
        {showCategory ? <span className="me-1.5 text-xs text-muted">{CATEGORY_LABEL[e.category]} ·</span> : null}
        {e.title ? <span className="font-medium">{e.title}: </span> : null}
        {e.action}
        {e.newDevice ? (
          <span className="ms-1.5 inline-flex items-center gap-1 rounded-full bg-planned-soft px-1.5 text-[11px] font-medium">
            <Sparkles className="size-3" /> {t("settings.sessions.newDevice")}
          </span>
        ) : null}
        {g.count > 1 ? (
          <span className="text-muted">
            {" "}
            · {sameDay ? t("settings.activitySection.timesBetween", { count: g.count, from: clockOf(g.from), to: clockOf(g.to) }) : t("settings.activitySection.timesFromTo", { count: g.count, from: fmtDate(g.from), to: fmtDate(g.to) })}
          </span>
        ) : e.detail ? (
          <span className="text-muted"> · {e.detail}</span>
        ) : null}
      </span>
      <time dateTime={g.to} className="num shrink-0 text-xs text-muted">
        {fmtDateTime(g.to)}
      </time>
    </li>
  );
}

const PAGE = 40;

/** Settings → Activity: everything in one filterable list, 12 months, CSV export, no IP addresses. */
export function ActivitySection() {
  const t = useTranslations();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [category, setCategory] = useState<ActivityCategory | "all">("all");
  const [action, setAction] = useState("all");
  const [doc, setDoc] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    void getActivity().then((r) => {
      if (!r.ok) return setItems([]);
      setItems(r.data.items);
      setMissing(r.data.missing.general && r.data.missing.documents);
    });
  }, []);

  const actions = useMemo(() => [...new Set((items ?? []).filter((i) => category === "all" || i.category === category).map((i) => i.action))].sort(), [items, category]);
  const documents = useMemo(() => {
    const m = new Map<string, string>();
    for (const i of items ?? []) if (i.documentId && i.title && !m.has(i.documentId)) m.set(i.documentId, i.title);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [items]);
  const filtered = useMemo(() => filterActivity(items ?? [], { category, action, documentId: doc, from: from || null, to: to || null }), [items, category, action, doc, from, to]);
  const groups = useMemo(() => groupActivity(filtered), [filtered]);
  const newDevices = (items ?? []).filter((i) => i.newDevice && epochMs() - new Date(i.at).getTime() < 30 * 86400000).length;

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([activityCsv(filtered)], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `atlas-activity-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <SettingsSection id="activity" icon={History} title={t("settings.documents.activity")} description={t("settings.activity.description")} status={newDevices ? <StatusChip tone="warn">{t("settings.activitySection.newDevices", { count: newDevices })}</StatusChip> : null}>
      {items === null ? (
        <Loader2 className="size-4 animate-spin text-muted" />
      ) : missing ? (
        <EmptyState>{t("settings.activity.migration")}</EmptyState>
      ) : (
        <>
          <SettingRow full label={t("settings.shareLinks.filters")}>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <NativeSelect aria-label={t("settings.activity.kind")} value={category} onChange={(e) => (setCategory(e.target.value as ActivityCategory | "all"), setAction("all"), setShown(PAGE))}>
                <option value="all">{t("settings.activity.allKinds")}</option>
                {ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect aria-label={t("settings.activity.event")} value={action} onChange={(e) => (setAction(e.target.value), setShown(PAGE))}>
                <option value="all">{t("settings.activity.allEvents")}</option>
                {actions.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </NativeSelect>
              <NativeSelect aria-label={t("settings.activity.document")} value={doc} onChange={(e) => (setDoc(e.target.value), setShown(PAGE))} disabled={!documents.length}>
                <option value="all">{t("settings.activity.allDocuments")}</option>
                {documents.map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </NativeSelect>
              <div className="flex items-center gap-2 text-xs text-muted">
                <span aria-hidden>{t("settings.activity.from")}</span>
                <Input type="date" aria-label={t("settings.activity.from")} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="flex-1" />
              </div>
              <div className="flex items-center gap-2 text-xs text-muted">
                <span aria-hidden>{t("settings.activity.to")}</span>
                <Input type="date" aria-label={t("settings.activity.to")} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="flex-1" />
              </div>
              <Button variant="secondary" onClick={exportCsv} disabled={!filtered.length}>
                <Download /> {t("settings.activity.exportCsv")}
              </Button>
            </div>
          </SettingRow>
          <SettingRow full label={`${groups.length} ${groups.length === 1 ? "line" : "lines"}`} hint={t("settings.activity.repeatsHint")}>
            {groups.length ? (
              <>
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {groups.slice(0, shown).map((g) => (
                    <ActivityLine key={`${g.first.id}`} g={g} showCategory={category === "all"} />
                  ))}
                </ul>
                {groups.length > shown ? (
                  <Button variant="link" size="sm" className="self-start px-0" onClick={() => setShown(groups.length)}>
                    {t("settings.documents.showAll", { count: groups.length })}
                  </Button>
                ) : null}
              </>
            ) : (
              <EmptyState>{t("settings.activity.noMatch")}</EmptyState>
            )}
          </SettingRow>
        </>
      )}
    </SettingsSection>
  );
}
