"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { FileText, HeartPulse, KeyRound, Loader2, Lock, Maximize2, Pencil, Phone, Plus, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { getMedicalCard, saveMedicalCard, saveMedicalTranslation, translateMedicalCard } from "@/actions/safety";
import { unlockVault } from "@/actions/vault";
import { telHref } from "@/lib/country-info";
import { fmtDate } from "@/lib/dates";
import { filledFields, MAX_MEDICAL_FIELDS, MEDICAL_SUGGESTIONS, type MedicalCard, type MedicalField, type MedicalTranslation } from "@/lib/medical";
import { openOfflineJson, OFFLINE_MIN_PASSPHRASE, saveOfflineJson, unlockOffline } from "@/lib/offline-vault";
import { insuranceFor, type SosInsurance, type SosPrivate } from "@/lib/sos";
import { privateSavedAt, SOS_PRIVATE_NAME } from "@/lib/sos-client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";
import { PinPad } from "@/components/vault/pin-pad";
import { BigAction, CopyButton, FullScreenCard, InfoRow, SosHint, SosSection } from "./sos-ui";

type Opened = { insurance: SosInsurance[]; medical: MedicalCard; savedAt: string; source: "server" | "offline" };
type TripRef = { id: string; start: string | null; end: string | null; countryIds: string[] };

/**
 * Insurance and the medical card: behind the PIN online, behind the offline passphrase offline.
 * The offline copy is made only when I choose "Keep for offline", sealed with the offline passphrase.
 */
export function PrivateSections({ online, trip, lang, langName, onOpened }: { online: boolean; trip: TripRef | null; lang: string | null; langName: string | null; onOpened?: (o: { insurance: SosInsurance | null; medical: MedicalCard } | null) => void }) {
  const [state, setState] = useState<SosPrivate | { state: "loading" } | { state: "offline"; savedAt: string | null } | null>({ state: "loading" });
  const [opened, setOpened] = useState<Opened | null>(null);
  const [key, setKey] = useState<CryptoKey | null>(null);

  const load = useCallback(async () => {
    if (!navigator.onLine) return setState({ state: "offline", savedAt: await privateSavedAt() });
    try {
      const res = await fetch("/api/sos/private", { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as SosPrivate;
      setState(data);
      if (data.state === "open") setOpened({ insurance: data.insurance, medical: data.medical, savedAt: data.generatedAt, source: "server" });
    } catch {
      setState({ state: "offline", savedAt: await privateSavedAt() });
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load, online]);

  // With the passphrase entered in this tab, every fresh copy replaces the sealed one.
  useEffect(() => {
    if (key && opened?.source === "server") void saveOfflineJson(key, SOS_PRIVATE_NAME, { insurance: opened.insurance, medical: opened.medical }).catch(() => undefined);
  }, [key, opened]);

  const policy = opened && trip ? insuranceFor(opened.insurance, trip) : null;
  useEffect(() => {
    onOpened?.(opened ? { insurance: policy, medical: opened.medical } : null);
  }, [opened, policy, onOpened]);

  const lock = () => {
    setOpened(null);
    setKey(null);
    void load();
  };

  if (!state || state.state === "loading")
    return (
      <SosSection id="sos-private" icon={ShieldCheck} title="Insurance & medical">
        <Loader2 className="mx-auto size-5 animate-spin text-muted" />
      </SosSection>
    );

  if (!opened) {
    return (
      <SosSection id="sos-private" icon={Lock} title="Insurance & medical">
        {state.state === "no_pin" && (
          <SosHint>
            Insurance details and the medical card show here behind your PIN.{" "}
            <a href="/settings/security#s-pin" className="font-medium text-accent">
              Set a PIN
            </a>{" "}
            to use them.
          </SosHint>
        )}
        {state.state === "locked" && (
          <div className="flex flex-col items-center gap-2">
            <PinPad length={state.pinLength} lockedUntil={state.lockedUntil} submit={unlockVault} onUnlocked={() => void load()} title="Enter your PIN to show insurance and medical info" />
          </div>
        )}
        {state.state === "offline" && <OfflineUnlock savedAt={state.savedAt} onOpen={(o, k) => (setOpened(o), setKey(k))} />}
      </SosSection>
    );
  }

  return (
    <>
      <InsuranceCard policy={policy} hasAny={opened.insurance.length > 0} onLock={lock} />
      <MedicalSection card={opened.medical} online={online && opened.source === "server"} lang={lang} langName={langName} onChange={(medical) => setOpened({ ...opened, medical })} />
      <KeepOffline opened={opened} keyInMemory={key} setKey={setKey} />
    </>
  );
}

function OfflineUnlock({ savedAt, onOpen }: { savedAt: string | null; onOpen: (o: Opened, key: CryptoKey) => void }) {
  const [pass, setPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!savedAt) return <SosHint>Offline, and not saved on this device. Next time you&apos;re online, unlock with your PIN here and choose “Keep for offline”.</SosHint>;
  const open = () =>
    start(async () => {
      setError(null);
      try {
        const k = await unlockOffline(pass);
        const got = await openOfflineJson<{ insurance: SosInsurance[]; medical: MedicalCard }>(k, SOS_PRIVATE_NAME);
        if (!got) throw new Error("Not saved on this device.");
        setPass("");
        onOpen({ ...got.value, savedAt: got.savedAt, source: "offline" }, k);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not unlock.");
      }
    });
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        open();
      }}
    >
      <SosHint>Offline: enter your offline passphrase. Saved {fmtDate(savedAt.slice(0, 10))}.</SosHint>
      <Field label="Offline passphrase" htmlFor="sos-offline-pass" error={error ?? undefined}>
        <Input id="sos-offline-pass" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} className="h-12 text-base" />
      </Field>
      <Button type="submit" size="lg" disabled={pending || !pass}>
        {pending ? <Loader2 className="animate-spin" /> : <KeyRound />} Unlock
      </Button>
    </form>
  );
}

function KeepOffline({ opened, keyInMemory, setKey }: { opened: Opened; keyInMemory: CryptoKey | null; setKey: (k: CryptoKey) => void }) {
  const [asking, setAsking] = useState(false);
  const [pass, setPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [savedAt, setSavedAt] = useState<string | null>(null);
  useEffect(() => {
    void privateSavedAt().then(setSavedAt);
  }, [keyInMemory]);
  if (opened.source === "offline") return <SosHint>Offline copy from {fmtDate(opened.savedAt.slice(0, 10))}.</SosHint>;
  const keep = () =>
    start(async () => {
      setError(null);
      try {
        const k = await unlockOffline(pass);
        await saveOfflineJson(k, SOS_PRIVATE_NAME, { insurance: opened.insurance, medical: opened.medical });
        setKey(k);
        setPass("");
        setAsking(false);
        toast.success("Kept for offline, encrypted on this device");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save.");
      }
    });
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <KeyRound className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
        <div className="flex-1 text-sm">
          <p className="font-medium">{savedAt ? `Kept for offline · ${fmtDate(savedAt.slice(0, 10))}` : "Not kept for offline"}</p>
          <p className="text-muted">Insurance and medical info, encrypted with your offline passphrase on this device only.</p>
        </div>
        {!asking && !keyInMemory && (
          <Button variant="secondary" size="sm" onClick={() => setAsking(true)}>
            {savedAt ? "Update" : "Keep for offline"}
          </Button>
        )}
      </div>
      {asking && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            keep();
          }}
        >
          <Field label="Offline passphrase" htmlFor="sos-keep-pass" error={error ?? undefined} hint={`The same as for offline documents. The first one you enter sets it (at least ${OFFLINE_MIN_PASSPHRASE} characters).`}>
            <Input id="sos-keep-pass" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending || pass.length < OFFLINE_MIN_PASSPHRASE}>
              {pending && <Loader2 className="animate-spin" />} Keep for offline
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ insurance */

function InsuranceCard({ policy, hasAny, onLock }: { policy: SosInsurance | null; hasAny: boolean; onLock: () => void }) {
  return (
    <SosSection
      id="sos-insurance"
      icon={ShieldCheck}
      title="Insurance"
      aside={
        <Button variant="ghost" size="sm" onClick={onLock}>
          <Lock /> Lock
        </Button>
      }
    >
      {!policy ? (
        <SosHint>
          {hasAny ? "No policy covers this trip's dates." : "No travel insurance yet."}{" "}
          <a href="/documents" className="font-medium text-accent">
            Add it in Documents
          </a>
          .
        </SosHint>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <p className="text-lg font-semibold">{policy.insurer ?? policy.title}</p>
            {policy.hotline && <InfoRow label="24/7 hotline">{policy.hotline}</InfoRow>}
            {policy.policyNo && <InfoRow label="Policy number">{policy.policyNo}</InfoRow>}
            {(policy.from || policy.to) && <InfoRow label="Valid">{[policy.from && fmtDate(policy.from), policy.to && fmtDate(policy.to)].filter(Boolean).join(" – ")}</InfoRow>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {telHref(policy.hotline) && (
              <BigAction icon={Phone} href={telHref(policy.hotline)} className="col-span-2 border-transparent bg-danger text-white hover:bg-danger/90">
                Call the hotline
              </BigAction>
            )}
            {policy.policyNo && <CopyButton value={policy.policyNo} label="Copy policy number" />}
            <BigAction icon={FileText} href={`/documents?open=${policy.id}`}>
              Document
            </BigAction>
          </div>
          {!policy.hotline && <SosHint>Add the insurer and 24/7 hotline to the insurance document.</SosHint>}
        </>
      )}
    </SosSection>
  );
}

/* ------------------------------------------------------------ medical card */

const newField = (label = ""): MedicalField => ({ id: Math.random().toString(36).slice(2, 10), label, value: "" });

function MedicalSection({ card, online, lang, langName, onChange }: { card: MedicalCard; online: boolean; lang: string | null; langName: string | null; onChange: (c: MedicalCard) => void }) {
  const [editing, setEditing] = useState(false);
  const [show, setShow] = useState(false);
  const [translating, setTranslating] = useState<MedicalTranslation | null>(null);
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  const filled = filledFields(card);
  const translation = card.translation && card.translation.fields.length ? card.translation : null;

  const askAi = async () => {
    if (!lang) return;
    const text = filled.map((f) => `${f.label}: ${f.value}`).join("\n");
    const yes = await confirm({ title: `Send this to the AI to translate into ${langName ?? lang}?`, description: `${text}\n\nOnly this text is sent, once. You check the translation before it is saved.`, confirmLabel: "Translate" });
    if (!yes) return;
    start(async () => {
      const res = await translateMedicalCard(lang, filled.map((f) => f.id));
      if (!res.ok) return void toast.error(res.error);
      setTranslating(res.data);
    });
  };

  const saveTranslation = (t: MedicalTranslation | null) =>
    start(async () => {
      const res = await saveMedicalTranslation(t);
      if (!res.ok) return void toast.error(res.error);
      onChange(res.data);
      setTranslating(null);
      toast.success(t ? "Translation saved" : "Translation removed");
    });

  if (editing) return <MedicalEditor card={card} onDone={(c) => (c && onChange(c), setEditing(false))} />;

  return (
    <SosSection id="sos-medical" icon={HeartPulse} title="Medical card">
      {!card.enabled || !filled.length ? (
        <>
          <SosHint>Off. Fill in only what you want a medic to know, such as blood type or allergies. It stays behind your PIN.</SosHint>
          {online && (
            <Button variant="secondary" onClick={() => setEditing(true)} className="self-start">
              <Plus /> Set up the medical card
            </Button>
          )}
        </>
      ) : (
        <>
          <dl className="flex flex-col gap-3">
            {filled.map((f) => (
              <div key={f.id}>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted">{f.label}</dt>
                <dd className="text-base select-text">{f.value}</dd>
              </div>
            ))}
          </dl>
          <BigAction icon={Maximize2} onClick={() => setShow(true)} className="border-transparent bg-ink text-bg hover:bg-ink/90">
            Show to medic
          </BigAction>
          {online && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                <Pencil /> Edit
              </Button>
              {lang && (
                <Button variant="secondary" size="sm" onClick={() => setTranslating({ language: lang, source: "mine", fields: filled.map((f) => ({ id: f.id, label: translation?.fields.find((x) => x.id === f.id)?.label ?? "", value: translation?.fields.find((x) => x.id === f.id)?.value ?? "" })) })}>
                  <Pencil /> {translation ? "Edit translation" : `Write a ${langName ?? lang} translation`}
                </Button>
              )}
              {lang && (
                <Button variant="secondary" size="sm" onClick={() => void askAi()} disabled={pending}>
                  {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} Translate with AI
                </Button>
              )}
              {translation && (
                <Button variant="ghost" size="sm" onClick={() => saveTranslation(null)} disabled={pending}>
                  <Trash2 /> Remove translation
                </Button>
              )}
            </div>
          )}
          {translating && (
            <form
              className="flex flex-col gap-3 rounded-xl border border-border p-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveTranslation(translating);
              }}
            >
              {translating.source === "ai" && <p className="text-sm font-medium text-planned">AI translation: check it before saving.</p>}
              {translating.fields.map((t, i) => {
                const orig = filled.find((f) => f.id === t.id);
                return (
                  <div key={t.id} className="flex flex-col gap-1.5">
                    <p className="text-xs text-muted">
                      {orig?.label}: {orig?.value}
                    </p>
                    <Input aria-label={`${orig?.label ?? "Field"} label, translated`} lang={translating.language} value={t.label} placeholder="Label" onChange={(e) => setTranslating({ ...translating, fields: translating.fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                    <Textarea aria-label={`${orig?.label ?? "Field"}, translated`} lang={translating.language} value={t.value} className="min-h-16" onChange={(e) => setTranslating({ ...translating, fields: translating.fields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
                  </div>
                );
              })}
              <div className="flex gap-2">
                <Button type="submit" disabled={pending}>
                  Save translation
                </Button>
                <Button variant="ghost" onClick={() => setTranslating(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
          <FullScreenCard open={show} onClose={() => setShow(false)} title="Medical information">
            <h2 className="font-display text-3xl font-semibold">Medical information</h2>
            <dl className="flex w-full flex-col gap-5 text-left">
              {filled.map((f) => {
                const t = translation?.fields.find((x) => x.id === f.id);
                return (
                  <div key={f.id} className="border-b border-border pb-4">
                    {t?.value ? (
                      <>
                        <dt lang={translation!.language} className="text-base font-medium text-muted">
                          {t.label || f.label}
                        </dt>
                        <dd lang={translation!.language} className="text-3xl font-semibold leading-snug">
                          {t.value}
                        </dd>
                        <p className="mt-1 text-base text-muted">
                          {f.label}: {f.value}
                        </p>
                      </>
                    ) : (
                      <>
                        <dt className="text-base font-medium text-muted">{f.label}</dt>
                        <dd className="text-3xl font-semibold leading-snug">{f.value}</dd>
                      </>
                    )}
                  </div>
                );
              })}
            </dl>
          </FullScreenCard>
        </>
      )}
    </SosSection>
  );
}

function MedicalEditor({ card, onDone }: { card: MedicalCard; onDone: (c: MedicalCard | null) => void }) {
  const [enabled, setEnabled] = useState(card.enabled || !card.fields.length);
  const [fields, setFields] = useState<MedicalField[]>(card.fields.length ? card.fields : MEDICAL_SUGGESTIONS.slice(0, 4).map((l) => newField(l)));
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const res = await saveMedicalCard({ enabled, fields: fields.filter((f) => f.label.trim()) });
      if (!res.ok) return void toast.error(res.error);
      toast.success("Medical card saved");
      onDone(res.data);
    });
  // Refresh from the server in case another device changed it.
  useEffect(() => {
    void getMedicalCard().then((r) => r.ok && r.data.fields.length && setFields(r.data.fields));
  }, []);
  const unused = MEDICAL_SUGGESTIONS.filter((s) => !fields.some((f) => f.label === s));
  return (
    <SosSection id="sos-medical" icon={HeartPulse} title="Medical card">
      <label className="flex items-center justify-between gap-3">
        <span className="text-base font-medium">Show the medical card on the SOS page</span>
        <Switch checked={enabled} onCheckedChange={setEnabled} />
      </label>
      <SosHint>Fill in only what you choose. Empty fields are left out. Never sent to the AI unless you ask to translate it.</SosHint>
      <ul className="flex flex-col gap-3">
        {fields.map((f, i) => (
          <li key={f.id} className={cn("flex flex-col gap-1.5 rounded-xl border border-border p-3")}>
            <div className="flex items-center gap-2">
              <Input aria-label="Label" value={f.label} maxLength={60} onChange={(e) => setFields(fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className="font-medium" />
              <Button variant="ghost" size="icon-sm" onClick={() => setFields(fields.filter((_, j) => j !== i))} aria-label={`Remove ${f.label || "field"}`}>
                <Trash2 />
              </Button>
            </div>
            <Textarea aria-label={f.label || "Value"} value={f.value} maxLength={500} onChange={(e) => setFields(fields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} className="min-h-14" />
          </li>
        ))}
      </ul>
      {fields.length < MAX_MEDICAL_FIELDS && (
        <div className="flex flex-wrap gap-2">
          {unused.map((s) => (
            <Button key={s} variant="secondary" size="sm" onClick={() => setFields([...fields, newField(s)])}>
              <Plus /> {s}
            </Button>
          ))}
          <Button variant="secondary" size="sm" onClick={() => setFields([...fields, newField()])}>
            <Plus /> Other
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button onClick={save} disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Save
        </Button>
        <Button variant="ghost" onClick={() => onDone(null)}>
          Cancel
        </Button>
      </div>
    </SosSection>
  );
}
