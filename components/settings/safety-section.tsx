"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LifeBuoy, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveEmergencyContacts } from "@/actions/safety";
import { emergencyContactSchema, MAX_EMERGENCY_CONTACTS, type EmergencyContact, type Prefs } from "@/lib/prefs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";
import { BlurField, EmptyState, Segmented, SettingRow, SettingsSection, SettingsSubheading, savedToast } from "./ui";
import { usePrefs } from "./use-prefs";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const blank = (): EmergencyContact => ({ id: crypto.randomUUID().slice(0, 12), name: "", relation: "", phone: "", whatsapp: false, telegram: "" });

/** Settings → Safety & health: emergency contacts for the SOS page and the sleep profile the jet lag planner uses. */
export function SafetySection({ initial }: { initial: Prefs }) {
  const t = useTranslations();
  const { prefs, save, commit } = usePrefs(initial);
  const s = prefs.sleep;
  return (
    <SettingsSection id="safety" icon={LifeBuoy} title={t("settings.safety.title")} description={t("settings.safety.description")}>
      <SettingsSubheading first>{t("settings.safety.contactsHeading")}</SettingsSubheading>
      <ContactsEditor initial={prefs.safety.contacts} />

      <SettingsSubheading>{t("settings.safety.sleepHeading")}</SettingsSubheading>
      <SettingRow id="s-sleep-times" label={t("settings.safety.sleepTimes")} hint={t("settings.safety.sleepTimesHint")}>
        <div className="flex items-start gap-2">
          <BlurField id="s-bed" type="time" aria-label={t("settings.safety.bedtime")} value={s.bed} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : t("validation.timeFormat"))} onCommit={(v) => commit({ sleep: { bed: v } })} />
          <BlurField id="s-wake" type="time" aria-label={t("settings.safety.wake")} value={s.wake} className="w-[128px]" validate={(v) => (TIME.test(v) ? null : t("validation.timeFormat"))} onCommit={(v) => commit({ sleep: { wake: v } })} />
        </div>
      </SettingRow>
      <SettingRow id="s-sleep-adapt" label={t("settings.safety.adapt")} hint={t("settings.safety.adaptHint")}>
        <Segmented
          id="s-adapt"
          label={t("settings.safety.adapt")}
          value={s.adapt}
          options={[
            { value: "normal", label: t("settings.recapFields.speedNormal") },
            { value: "slow", label: t("settings.recapFields.speedSlow") },
          ]}
          onChange={(v) => void save({ sleep: { adapt: v } }, { sleep: { adapt: s.adapt } })}
        />
      </SettingRow>
      <p className="mt-2 text-xs text-muted">{t.rich("settings.safetySection.medicalOnSos", { link: (c) => <Link href="/sos" className="underline underline-offset-2">{c}</Link> })}</p>
    </SettingsSection>
  );
}

function ContactsEditor({ initial }: { initial: EmergencyContact[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [list, setList] = useState(initial);
  const [editing, setEditing] = useState<EmergencyContact | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const persist = async (next: EmergencyContact[], undo?: EmergencyContact[]) => {
    setBusy(true);
    const res = await saveEmergencyContacts(next);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    setList(res.data);
    router.refresh();
    savedToast(undo ? () => void saveEmergencyContacts(undo).then((r) => r.ok && (setList(r.data), toast.success(t("common.undone")))) : undefined);
    return true;
  };

  const submit = async () => {
    if (!editing) return;
    const parsed = emergencyContactSchema.safeParse(editing);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    const exists = list.some((c) => c.id === parsed.data.id);
    const next = exists ? list.map((c) => (c.id === parsed.data.id ? parsed.data : c)) : [...list, parsed.data];
    if (await persist(next)) setEditing(null);
  };

  const field = (key: "name" | "relation" | "phone" | "telegram", label: string, props: React.ComponentProps<typeof Input> = {}) =>
    editing ? (
      <label className="grid gap-1 text-sm">
        <span className="text-muted">{label}</span>
        <Input value={editing[key]} aria-invalid={!!errors[key]} onChange={(e) => (setEditing({ ...editing, [key]: e.target.value }), setErrors({ ...errors, [key]: "" }))} {...props} />
        {errors[key] ? <span className="text-xs text-danger">{errors[key]}</span> : null}
      </label>
    ) : null;

  return (
    <SettingRow id="s-emergency-contacts" full label={t("settings.safety.contacts")} hint={t("settings.safety.contactsHint")}>
      {list.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {list.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{c.name}</span>
                {c.relation ? <span className="text-muted"> · {c.relation}</span> : null}
                <span className="block truncate text-xs text-muted">
                  {c.phone}
                  {c.whatsapp ? " · WhatsApp" : ""}
                  {c.telegram ? ` · Telegram ${c.telegram}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 gap-1">
                <Button size="icon" variant="ghost" aria-label={t("settings.safety.editContact", { name: c.name })} onClick={() => (setErrors({}), setEditing(c))}>
                  <Pencil className="size-4" />
                </Button>
                <Button size="icon" variant="ghost" aria-label={t("settings.safety.removeContact", { name: c.name })} disabled={busy} onClick={() => void persist(list.filter((x) => x.id !== c.id), list)}>
                  <Trash2 className="size-4" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>{t("settings.safety.noContacts")}</EmptyState>
      )}

      {editing ? (
        <div className="mt-3 grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
          {field("name", t("common.name"), { autoFocus: true, maxLength: 80 })}
          {field("relation", t("settings.safetySection.relation"), { placeholder: t("settings.safety.relationPlaceholder"), maxLength: 60 })}
          {field("phone", t("settings.safetySection.phone"), { type: "tel", inputMode: "tel", placeholder: "+994 50 123 45 67", maxLength: 40 })}
          {field("telegram", t("settings.safetySection.telegramUsername"), { placeholder: "@name", maxLength: 40 })}
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={editing.whatsapp} onCheckedChange={(v) => setEditing({ ...editing, whatsapp: v })} aria-label={t("settings.safety.whatsappLabel")} />
            {t("settings.safety.whatsapp")}
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {t("common.cancel")}
            </Button>
            <Button disabled={busy} onClick={() => void submit()}>
              {t("settings.safety.saveContact")}
            </Button>
          </div>
        </div>
      ) : list.length < MAX_EMERGENCY_CONTACTS ? (
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => (setErrors({}), setEditing(blank()))}>
          <Plus className="size-4" /> {t("settings.safety.addContact")}
        </Button>
      ) : (
        <p className="mt-2 text-xs text-muted">{t("settings.safety.maxContacts", { count: MAX_EMERGENCY_CONTACTS })}</p>
      )}
    </SettingRow>
  );
}
