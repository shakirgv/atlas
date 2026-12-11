"use client";
import { useActionState, useEffect } from "react";
import { ArrowRight, Loader2, Lock, Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { signIn, type SignInState } from "@/actions/auth";
import { clearOfflineCopies } from "@/lib/offline-vault";
import { clearSosCache } from "@/lib/sos-client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export function LoginForm({ next, signedOut }: { next?: string; signedOut?: boolean }) {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, undefined);
  // Signing out removes the encrypted offline document copies and the SOS page's offline copy from this device.
  useEffect(() => {
    if (signedOut) void clearSosCache().then(() => clearOfflineCopies());
  }, [signedOut]);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">{t("email")}</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input id="email" name="email" type="email" autoComplete="email" required autoFocus className="ps-9" placeholder={t("emailPlaceholder")} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">{t("password")}</Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input id="password" name="password" type="password" autoComplete="current-password" required className="ps-9" placeholder="••••••••" />
        </div>
      </div>
      {state?.error ? (
        <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending} className="mt-2">
        {pending ? <Loader2 className="animate-spin" /> : null}
        {t("signIn")}
        {!pending ? <ArrowRight /> : null}
      </Button>
      <p className="text-center text-xs text-muted">{t("privateNote")}</p>
    </form>
  );
}
