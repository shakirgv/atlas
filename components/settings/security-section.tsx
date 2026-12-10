"use client";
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
      title="Save your recovery codes"
      description="If you lose your phone, each code signs you in once instead of the app's code. They are shown only now."
      footer={
        <Button onClick={onDone} disabled={!saved}>
          Done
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
          <Button variant="secondary" size="sm" onClick={() => void navigator.clipboard.writeText(codes.join("\n")).then(() => toast.success("Copied"))}>
            <Copy /> Copy
          </Button>
          <Button variant="secondary" size="sm" onClick={download}>
            <Download /> Download .txt
          </Button>
          <Button variant="secondary" size="sm" onClick={print}>
            <Printer /> Print
          </Button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={saved} onCheckedChange={(v) => setSaved(v === true)} /> I saved them somewhere safe
        </label>
      </div>
    </ResponsiveDialog>
  );
}

function TwoFactor({ enabled }: { enabled: boolean }) {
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
      toast.success("Two-factor login is on");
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
      toast.success("Two-factor login is off");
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
      <SettingRow id="s-authenticator" label="Authenticator app" hint={enabled ? "Signing in asks for a code from your app. Even with your password, nobody can reach your data without it." : "Ask for a code from an authenticator app when signing in, so a leaked password isn't enough."}>
        {enabled ? <StatusChip tone="ok">Enabled ✓</StatusChip> : <StatusChip>Off</StatusChip>}
        {enabled ? (
          <Button variant="secondary" size="sm" onClick={() => (setCode(""), setDisabling(true))}>
            Turn off
          </Button>
        ) : (
          <Button size="sm" onClick={begin} disabled={pending}>
            Set up
          </Button>
        )}
      </SettingRow>
      {enabled ? (
        <SettingRow
          id="s-recovery-codes"
          label="Recovery codes"
          hint={
            !status
              ? "Checking…"
              : !status.available
                ? "Recovery codes need SUPABASE_SERVICE_ROLE_KEY on the server."
                : status.ready
                  ? `${status.left} of ${status.total} codes left. Each signs you in once if you lose your phone.`
                  : "None yet. Regenerate them with a code from your app (if the app was set up before recovery codes existed, turn two-factor off and on again)."
          }
        >
          {status?.ready ? <StatusChip tone={status.left <= 2 ? "warn" : "ok"}>{status.left} left</StatusChip> : null}
          <Button variant="secondary" size="sm" disabled={!status?.available} onClick={() => (setCode(""), setRegenerating(true))}>
            Regenerate
          </Button>
        </SettingRow>
      ) : null}

      {enroll && (
        <ResponsiveDialog
          open
          onOpenChange={(o) => !o && setEnroll(null)}
          title="Set up your authenticator"
          description="Scan this with your app, then type the code it shows."
          footer={
            <SubmitButton form="mfa-enroll" pending={pending} disabled={code.length !== 6}>
              Turn on
            </SubmitButton>
          }
        >
          <form id="mfa-enroll" onSubmit={confirm} className="flex flex-col items-center gap-4 pb-2">
            <img src={enroll.qr} alt="QR code for your authenticator app" className="size-48 rounded-xl bg-white p-2" />
            <div className="w-full text-center">
              <p className="text-xs text-muted">Can&apos;t scan it? Enter this key:</p>
              <p className="mt-0.5 break-all font-mono text-sm">{enroll.secret}</p>
            </div>
            <Field label="6-digit code" htmlFor="mfa-new" className="w-full">
              <CodeField id="mfa-new" value={code} onChange={setCode} />
            </Field>
          </form>
        </ResponsiveDialog>
      )}
      {disabling && (
        <ResponsiveDialog
          open
          onOpenChange={setDisabling}
          title="Turn off two-factor login?"
          description="Enter a current code to confirm. Your recovery codes stop working too."
          footer={
            <SubmitButton form="mfa-off" pending={pending} disabled={code.length !== 6}>
              Turn off
            </SubmitButton>
          }
        >
          <form id="mfa-off" onSubmit={disable} className="pb-2">
            <Field label="6-digit code" htmlFor="mfa-current">
              <CodeField id="mfa-current" value={code} onChange={setCode} />
            </Field>
          </form>
        </ResponsiveDialog>
      )}
      {regenerating && (
        <ResponsiveDialog
          open
          onOpenChange={setRegenerating}
          title="Regenerate recovery codes?"
          description="Confirm with a current code from your app. Every old recovery code stops working."
          footer={
            <SubmitButton form="mfa-regen" pending={pending} disabled={code.length !== 6}>
              Regenerate
            </SubmitButton>
          }
        >
          <form id="mfa-regen" onSubmit={regenerate} className="pb-2">
            <Field label="6-digit code" htmlFor="mfa-regen-code">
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
      toast.success(hasPin ? "PIN changed" : "PIN set. Sensitive documents are locked.");
      onOpenChange(false);
      router.refresh();
    });
  };

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={hasPin ? "Change your PIN" : "Set a PIN"}
      description="Your password confirms it's you. Forgotten your PIN? Set a new one here."
      footer={
        <SubmitButton form="pin-form" pending={pending} disabled={!valid}>
          Save PIN
        </SubmitButton>
      }
    >
      <form id="pin-form" onSubmit={save} className="flex flex-col gap-4 pb-2">
        <Field label="Account password" htmlFor="pin-password">
          <Input id="pin-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="New PIN (4 to 8 digits)" htmlFor="pin-new">
            <Input id="pin-new" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(digits(e.target.value))} />
          </Field>
          <Field label="Repeat PIN" htmlFor="pin-again" error={again && pin !== again ? "Doesn't match" : undefined}>
            <Input id="pin-again" type="password" inputMode="numeric" autoComplete="new-password" value={again} onChange={(e) => setAgain(digits(e.target.value))} />
          </Field>
        </div>
      </form>
    </ResponsiveDialog>
  );
}

function RemovePinDialog({ onOpenChange }: { onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [password, setPassword] = useState("");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await removeVaultPin({ password });
      if (!res.ok) return void toast.error(res.error);
      toast.success("PIN removed. Documents are no longer locked.");
      onOpenChange(false);
      router.refresh();
    });
  };
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title="Remove your PIN?"
      description="Sensitive documents will open without a PIN."
      footer={
        <SubmitButton form="pin-remove" pending={pending} disabled={!password}>
          Remove PIN
        </SubmitButton>
      }
    >
      <form id="pin-remove" onSubmit={save} className="pb-2">
        <Field label="Account password" htmlFor="pin-remove-password">
          <Input id="pin-remove-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </form>
    </ResponsiveDialog>
  );
}

function PinVault({ hasPin, timeout }: { hasPin: boolean; timeout: number }) {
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
        label="PIN for sensitive documents"
        hint={hasPin ? "Passport, ID, visa, residence permit, driving licence, student ID, bank statement, insurance and vaccination documents need the PIN to open, and any other document you mark as sensitive." : "Set a PIN to lock your passport, visas, ID and insurance, even when your phone is unlocked."}
      >
        {hasPin ? <StatusChip tone="ok">On ✓</StatusChip> : <StatusChip tone="warn">Off</StatusChip>}
        <Button size="sm" variant={hasPin ? "secondary" : "primary"} onClick={() => setEditing(true)}>
          {hasPin ? "Change PIN" : "Set a PIN"}
        </Button>
        {hasPin && (
          <Button size="sm" variant="ghost" onClick={() => setRemoving(true)}>
            Remove
          </Button>
        )}
      </SettingRow>
      {hasPin && (
        <>
          <SettingRow id="s-lock-after" label="Lock again after" htmlFor="lock-timeout" hint="Without activity. The vault also locks when you tap Lock now, and after 5 wrong PINs for 5 minutes, then 15, then an hour.">
            <NativeSelect id="lock-timeout" value={String(minutes)} className={SELECT_W} onChange={(e) => saveTimeout(Number(e.target.value), minutes)}>
              {[...LOCK_TIMEOUTS, ...((LOCK_TIMEOUTS as readonly number[]).includes(minutes) ? [] : [minutes])].map((m) => (
                <option key={m} value={m}>
                  {lockTimeoutLabel(m)}
                </option>
              ))}
            </NativeSelect>
          </SettingRow>
          <SettingRow label="Lock when this tab is hidden" hint="This browser only.">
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
              aria-label="Lock when this tab is hidden"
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
  return (
    <SettingsSection id="security" icon={LockKeyhole} title="Security" description="Protects your data even if your password leaks or your phone is unlocked." status={mfaEnabled ? <StatusChip tone="ok">Two-factor on</StatusChip> : <StatusChip tone="warn">Two-factor off</StatusChip>}>
      <div data-testid="security-section" className="contents">
        <SettingsSubheading first>Sign-in</SettingsSubheading>
        <TwoFactor enabled={mfaEnabled} />
        <SettingsSubheading>Document PIN</SettingsSubheading>
        <PinVault hasPin={hasPin} timeout={timeout} />
      </div>
    </SettingsSection>
  );
}
