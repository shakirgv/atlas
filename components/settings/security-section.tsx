"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, LockKeyhole, Printer } from "lucide-react";
import { toast } from "sonner";
import { confirmMfaEnroll, disableMfa, getRecoveryStatus, regenerateRecoveryCodes, startMfaEnroll } from "@/actions/mfa";
import type { RecoveryStatus } from "@/lib/recovery-codes";
import { removeVaultPin, setLockTimeout, setVaultPin } from "@/actions/vault";
import { LOCK_TIMEOUTS, lockTimeoutLabel, PIN_PATTERN } from "@/lib/vault-mask";
import { SubmitButton } from "@/components/forms/form-bits";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Checkbox, Switch } from "@/components/ui/misc";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { LOCK_ON_HIDE_KEY } from "@/components/vault/vault-lock";

import { SELECT_W, SettingRow, SettingsSection, SettingsSubheading, StatusChip, savedToast } from "./ui";

function CodeField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return <Input id={id} autoFocus value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className="num text-center text-xl tracking-[0.3em]" />;
}

/** Shown once after setup or regeneration: copy, download or print, and "I saved them" before closing. */
function CodesDialog({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations();
  const [saved, setSaved] = useState(false);
  const text = `Atlas recovery codes\nEach code works once, in place of the authenticator app's code.\n\n${codes.join("\n")}\n`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "atlas-recovery-codes.txt" });
    a.click();
    URL.revokeObjectURL(url);
  };
  const print = () => {
    const w = window.open("", "_blank", "noopener,width=480,height=640");
    if (!w) return;
    w.document.title = "Atlas recovery codes";
    const pre = w.document.createElement("pre");
    pre.textContent = text;
    pre.style.font = "16px/1.8 ui-monospace, monospace";
    w.document.body.append(pre);
    w.print();
  };
  return (
    <ResponsiveDialog
      open
      dismissible={false}
      onOpenChange={() => saved && onDone()}
      title={t("settings.securityFields.saveCodesTitle")}
      description={t("settings.securityFields.saveCodesBody")}
      footer={
        <Button onClick={onDone} disabled={!saved}>
          {t("common.done")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <ul className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2 p-3 font-mono text-sm">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void navigator.clipboard.writeText(codes.join("\n")).then(() => toast.success(t("common.copied")))}>
            <Copy /> {t("common.copy")}
          </Button>
          <Button variant="secondary" size="sm" onClick={download}>
            <Download /> {t("settings.securityFields.downloadTxt")}
          </Button>
          <Button variant="secondary" size="sm" onClick={print}>
            <Printer /> {t("common.print")}
          </Button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={saved} onCheckedChange={(v) => setSaved(v === true)} /> {t("settings.securityFields.savedThem")}
        </label>
      </div>
    </ResponsiveDialog>
  );
}

function TwoFactor({ enabled }: { enabled: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [enroll, setEnroll] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [status, setStatus] = useState<RecoveryStatus | null>(null);
  const [code, setCode] = useState("");

  const loadStatus = () => void getRecoveryStatus().then((r) => r.ok && setStatus(r.data));
  useEffect(() => {
    if (enabled) loadStatus();
  }, [enabled]);

  const begin = () =>
    start(async () => {
      const res = await startMfaEnroll();
      if (!res.ok) return void toast.error(res.error);
      setCode("");
      setEnroll(res.data);
    });
  const confirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!enroll) return;
    start(async () => {
      const res = await confirmMfaEnroll(enroll.factorId, code);
      if (!res.ok) return void toast.error(res.error);
      setEnroll(null);
      toast.success(t("settings.security.mfaOn"));
      if (res.data.codes.length) setCodes(res.data.codes);
      router.refresh();
    });
  };
  const disable = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await disableMfa(code);
      if (!res.ok) return void toast.error(res.error);
      setDisabling(false);
      setCode("");
      toast.success(t("settings.security.mfaOff"));
      router.refresh();
    });
  };
  const regenerate = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await regenerateRecoveryCodes(code);
      if (!res.ok) return void toast.error(res.error);
      setRegenerating(false);
      setCode("");
      setCodes(res.data.codes);
      loadStatus();
    });
  };

  return (
    <>
      <SettingRow id="s-authenticator" label={t("settings.security.authenticator")} hint={enabled ? t("settings.security.onDescription") : t("settings.security.offDescription")}>
        {enabled ? <StatusChip tone="ok">{t("settings.securityFields.enabled")}</StatusChip> : <StatusChip>{t("common.off")}</StatusChip>}
        {enabled ? (
          <Button variant="secondary" size="sm" onClick={() => (setCode(""), setDisabling(true))}>
            {t("settings.security.turnOff")}
          </Button>
        ) : (
          <Button size="sm" onClick={begin} disabled={pending}>
            {t("settings.security.setUp")}
          </Button>
        )}
      </SettingRow>
      {enabled ? (
        <SettingRow
          id="s-recovery-codes"
          label={t("settings.securityFields.recoveryCodes")}
          hint={
            !status
              ? t("dashboard.headsUp.checking")
              : !status.available
                ? t("settings.securityFields.recoveryUnavailable")
                : status.ready
                  ? `${status.left} of ${status.total} codes left. Each signs you in once if you lose your phone.`
                  : "None yet. Regenerate them with a code from your app (if the app was set up before recovery codes existed, turn two-factor off and on again)."
          }
        >
          {status?.ready ? <StatusChip tone={status.left <= 2 ? "warn" : "ok"}>{t("budget.today.left", { amount: status.left })}</StatusChip> : null}
          <Button variant="secondary" size="sm" disabled={!status?.available} onClick={() => (setCode(""), setRegenerating(true))}>
            {t("settings.securityFields.regenerate")}
          </Button>
        </SettingRow>
      ) : null}

      {enroll && (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && setEnroll(null)}
          title={t("settings.security.setUpTitle")}
          description={t("settings.security.setUpDescription")}
          footer={
            <SubmitButton form="mfa-enroll" pending={pending} disabled={code.length !== 6}>
              {t("settings.security.turnOn")}
            </SubmitButton>
          }
        >
          <form id="mfa-enroll" onSubmit={confirm} className="flex flex-col items-center gap-4 pb-2">
            <img src={enroll.qr} alt={t("settings.security.qrAlt")} className="size-48 rounded-xl bg-white p-2" />
            <div className="w-full text-center">
              <p className="text-xs text-muted">Can&apos;t scan it? Enter this key:</p>
              <p className="mt-0.5 break-all font-mono text-sm">{enroll.secret}</p>
            </div>
            <Field label={t("auth.mfa.codeLabel")} htmlFor="mfa-new" className="w-full">
              <CodeField id="mfa-new" value={code} onChange={setCode} />
            </Field>
          </form>
        </ResponsiveDialog>
      )}
      {disabling && (
        <ResponsiveDialog
          open
          onOpenChange={setDisabling}
          title={t("settings.security.turnOffTitle")}
          description={t("settings.securityFields.turnOffConfirm")}
          footer={
            <SubmitButton form="mfa-off" pending={pending} disabled={code.length !== 6}>
              {t("settings.security.turnOff")}
            </SubmitButton>
          }
        >
          <form id="mfa-off" onSubmit={disable} className="pb-2">
            <Field label={t("auth.mfa.codeLabel")} htmlFor="mfa-current">
              <CodeField id="mfa-current" value={code} onChange={setCode} />
            </Field>
          </form>
        </ResponsiveDialog>
      )}
      {regenerating && (
        <ResponsiveDialog
          open
          onOpenChange={setRegenerating}
          title={t("settings.securityFields.regenerateTitle")}
          description={t("settings.securityFields.regenerateBody")}
          footer={
            <SubmitButton form="mfa-regen" pending={pending} disabled={code.length !== 6}>
              {t("settings.securityFields.regenerate")}
            </SubmitButton>
          }
        >
          <form id="mfa-regen" onSubmit={regenerate} className="pb-2">
            <Field label={t("auth.mfa.codeLabel")} htmlFor="mfa-regen-code">
              <CodeField id="mfa-regen-code" value={code} onChange={setCode} />
            </Field>
          </form>
        </ResponsiveDialog>
      )}
      {codes && <CodesDialog codes={codes} onDone={() => (setCodes(null), loadStatus())} />}
    </>
  );
}

function PinDialog({ hasPin, onOpenChange }: { hasPin: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const valid = PIN_PATTERN.test(pin) && pin === again && password.length > 0;
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await setVaultPin({ password, pin });
      if (!res.ok) return void toast.error(res.error);
      toast.success(hasPin ? t("settings.security.pinChanged") : t("settings.security.pinSet"));
      onOpenChange(false);
      router.refresh();
    });
  };

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={hasPin ? t("settings.security.changePinTitle") : t("settings.security.setPin")}
      description={t("settings.security.pinDescription")}
      footer={
        <SubmitButton form="pin-form" pending={pending} disabled={!valid}>
          {t("settings.security.savePin")}
        </SubmitButton>
      }
    >
      <form id="pin-form" onSubmit={save} className="flex flex-col gap-4 pb-2">
        <Field label={t("settings.security.accountPassword")} htmlFor="pin-password">
          <Input id="pin-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("settings.security.newPin")} htmlFor="pin-new">
            <Input id="pin-new" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(digits(e.target.value))} />
          </Field>
          <Field label={t("settings.security.repeatPin")} htmlFor="pin-again" error={again && pin !== again ? t("settings.security.noMatch") : undefined}>
            <Input id="pin-again" type="password" inputMode="numeric" autoComplete="new-password" value={again} onChange={(e) => setAgain(digits(e.target.value))} />
          </Field>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

function RemovePinDialog({ onOpenChange }: { onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [password, setPassword] = useState("");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await removeVaultPin({ password });
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("settings.security.pinRemoved"));
      onOpenChange(false);
      router.refresh();
    });
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("settings.security.removePinTitle")}
      description={t("settings.security.removePinBody")}
      footer={
        <SubmitButton form="pin-remove" pending={pending} disabled={!password}>
          {t("settings.security.removePin")}
        </SubmitButton>
      }
    >
      <form id="pin-remove" onSubmit={save} className="pb-2">
        <Field label={t("settings.security.accountPassword")} htmlFor="pin-remove-password">
          <Input id="pin-remove-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </form>
    </ResponsiveDialog>
  );
}

function PinVault({ hasPin, timeout }: { hasPin: boolean; timeout: number }) {
  const tx = useTranslations();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [minutes, setMinutes] = useState(timeout);
  const [hideLock, setHideLock] = useState(false);
  const [, start] = useTransition();

  useEffect(() => {
    const t = setTimeout(() => setHideLock(localStorage.getItem(LOCK_ON_HIDE_KEY) === "1"), 0);
    return () => clearTimeout(t);
  }, []);

  const saveTimeout = (value: number, before: number, undo = true) => {
    setMinutes(value);
    start(async () => {
      const res = await setLockTimeout(value);
      if (!res.ok) {
        toast.error(res.error);
        setMinutes(before);
        return;
      }
      router.refresh();
      if (undo) savedToast(() => saveTimeout(before, value, false));
    });
  };

  return (
    <>
      <SettingRow
        id="s-pin"
        label={tx("settings.security.pinSectionTitle")}
        hint={hasPin ? tx("settings.security.pinOnHint") : tx("settings.security.pinOffHint")}
      >
        {hasPin ? <StatusChip tone="ok">On ✓</StatusChip> : <StatusChip tone="warn">{tx("common.off")}</StatusChip>}
        <Button size="sm" variant={hasPin ? "secondary" : "primary"} onClick={() => setEditing(true)}>
          {hasPin ? tx("settings.security.changePin") : tx("settings.security.setPin")}
        </Button>
        {hasPin && (
          <Button size="sm" variant="ghost" onClick={() => setRemoving(true)}>
            {tx("common.remove")}
          </Button>
        )}
      </SettingRow>
      {hasPin && (
        <>
          <SettingRow id="s-lock-after" label={tx("settings.security.lockAfter")} htmlFor="lock-timeout" hint={tx("settings.security.lockAfterHint")}>
            <NativeSelect id="lock-timeout" value={String(minutes)} className={SELECT_W} onChange={(e) => saveTimeout(Number(e.target.value), minutes)}>
              {[...LOCK_TIMEOUTS, ...((LOCK_TIMEOUTS as readonly number[]).includes(minutes) ? [] : [minutes])].map((m) => (
                <option key={m} value={m}>
                  {lockTimeoutLabel(m)}
                </option>
              ))}
            </NativeSelect>
          </SettingRow>
          <SettingRow label={tx("settings.security.lockOnHidden")} hint={tx("settings.securityFields.thisBrowserOnly")}>
            <Switch
              checked={hideLock}
              onCheckedChange={(v) => {
                setHideLock(v);
                localStorage.setItem(LOCK_ON_HIDE_KEY, v ? "1" : "0");
                savedToast(() => {
                  setHideLock(!v);
                  localStorage.setItem(LOCK_ON_HIDE_KEY, v ? "0" : "1");
                });
              }}
              aria-label={tx("settings.security.lockOnHidden")}
            />
          </SettingRow>
        </>
      )}
      {editing && <PinDialog hasPin={hasPin} onOpenChange={setEditing} />}
      {removing && <RemovePinDialog onOpenChange={setRemoving} />}
    </>
  );
}

/** Settings → Security. */
export function SecuritySection({ mfaEnabled, hasPin, timeout }: { mfaEnabled: boolean; hasPin: boolean; timeout: number }) {
  const t = useTranslations();
  return (
    <SettingsSection id="security" icon={LockKeyhole} title={t("settings.securityTitle")} description={t("settings.securityDescription")} status={mfaEnabled ? <StatusChip tone="ok">{t("settings.securityFields.twoFactorOn")}</StatusChip> : <StatusChip tone="warn">{t("settings.securityFields.twoFactorOff")}</StatusChip>}>
      <div data-testid="security-section" className="contents">
        <SettingsSubheading first>{t("settings.securityFields.signIn")}</SettingsSubheading>
        <TwoFactor enabled={mfaEnabled} />
        <SettingsSubheading>{t("settings.securityFields.documentPin")}</SettingsSubheading>
        <PinVault hasPin={hasPin} timeout={timeout} />
      </div>
    </SettingsSection>
  );
}
