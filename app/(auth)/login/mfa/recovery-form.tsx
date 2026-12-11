"use client";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { verifyRecoveryLogin } from "@/actions/mfa";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** "Lost your phone?": one of the 10 recovery codes instead of the app's code. Each code works once. */
export function RecoveryForm({ next }: { next: string }) {
  const t = useTranslations("settings.recoveryLogin");
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-4 min-h-11 w-full text-sm font-medium text-accent">
        {t("useCode")}
      </button>
    );
  return (
    <form
      className="mt-6 flex flex-col gap-3 border-t border-border pt-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const res = await verifyRecoveryLogin(code);
          if (res.ok) return void window.location.assign(next);
          setError(res.error);
        });
      }}
    >
      <label htmlFor="recovery-code" className="text-sm font-medium">
        {t("label")}
      </label>
      <Input id="recovery-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} placeholder={t("placeholder")} className="num text-center tracking-widest" aria-describedby={error ? "recovery-error" : undefined} />
      {error && (
        <p id="recovery-error" role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending || code.replace(/[\s-]/g, "").length < 12}>
        {pending && <Loader2 className="animate-spin" />} {t("submit")}
      </Button>
      <p className="text-xs text-muted">{t("hint")}</p>
    </form>
  );
}
