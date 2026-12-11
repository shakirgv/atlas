"use client";
import { useTranslations } from "next-intl";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LockOpen } from "lucide-react";
import { toast } from "sonner";
import { lockVault } from "@/actions/vault";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/shell/workspace";

export const LOCK_ON_HIDE_KEY = "atlas:lock-on-hide";

/** "Lock now" in the top bar while the vault is open, plus the optional lock-when-hidden. */
export function VaultLockButton() {
  const t = useTranslations();
  const router = useRouter();
  const ws = useWorkspace();
  const [pending, start] = useTransition();
  const minutes = ws.settings?.lock_timeout_minutes ?? 5;

  const lock = () =>
    start(async () => {
      const res = await lockVault();
      if (!res.ok) return void toast.error(res.error);
      router.refresh();
    });

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === "hidden" && localStorage.getItem(LOCK_ON_HIDE_KEY) === "1") void lockVault();
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // Auto-lock: the server ends the unlock after the timeout without requests; this only makes the page
  // show it, by asking the server again once the time has passed with no activity here.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), minutes * 60_000 + 2_000);
    };
    const events = ["pointerdown", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, arm));
    };
  }, [minutes, router]);

  return (
    <Button variant="secondary" size="sm" onClick={lock} disabled={pending} className="max-md:size-10 max-md:px-0" aria-label={t("vault.lockDocumentsNow")}>
      <LockOpen className="text-accent" /> <span className="max-md:sr-only">{t("vault.lockNow")}</span>
    </Button>
  );
}
