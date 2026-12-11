"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Check, Copy, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** One block of the SOS page: a large heading, big tap targets inside. */
export function SosSection({ id, icon: Icon, title, aside, children, className }: { id: string; icon: LucideIcon; title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("card flex flex-col gap-4 p-4 sm:p-5", className)}>
      <div className="flex items-center gap-2.5">
        <Icon className="size-5 shrink-0 text-accent" aria-hidden />
        <h2 id={`${id}-title`} className="flex-1 text-lg font-semibold">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A large tap-to-call tile. */
export function CallTile({ href, label, number, tone = "danger", className }: { href: string; label: string; number: string; tone?: "danger" | "plain"; className?: string }) {
  return (
    <a
      href={href}
      className={cn(
        "flex min-h-24 flex-col justify-center gap-0.5 rounded-2xl px-4 py-3 shadow-sm transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        tone === "danger" ? "bg-danger text-white" : "border border-border bg-surface text-ink",
        className,
      )}
      aria-label={`${label}: ${number}`}
    >
      <span className={cn("text-sm font-medium", tone === "danger" ? "text-white/90" : "text-muted")}>{label}</span>
      <span className="font-display text-4xl font-semibold tabular-nums leading-none">{number}</span>
    </a>
  );
}

/** A big secondary action: call, mail, map, share. A link when `href` is given, else a button. */
export function BigAction({ href, onClick, icon: Icon, children, external, disabled, className }: { href?: string | null; onClick?: () => void; icon: LucideIcon; children: React.ReactNode; external?: boolean; disabled?: boolean; className?: string }) {
  const cls = cn(
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-[15px] font-medium shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors hover:bg-surface-2 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&_svg]:size-5",
    className,
  );
  if (href)
    return (
      <a href={href} className={cls} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
        <Icon aria-hidden /> {children}
      </a>
    );
  return (
    <button type="button" onClick={onClick} className={cls} disabled={disabled}>
      <Icon aria-hidden /> {children}
    </button>
  );
}

/** Copies a value, with a tick for a moment. */
export function CopyButton({ value, label, copiedText }: { value: string; label: string; copiedText?: string }) {
  const t = useTranslations();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      toast.success(copiedText ?? t("common.copied"));
      setTimeout(() => setDone(false), 1500);
    } catch {
      toast.error(t("sos.copyFailed"));
    }
  };
  return <BigAction icon={done ? Check : Copy} onClick={() => void copy()}>{label}</BigAction>;
}

/** Label + value, large and selectable. */
export function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-medium uppercase tracking-wide text-muted">{label}</span>
      <span className="select-text text-base leading-snug break-words">{children}</span>
    </div>
  );
}

/** A quiet line under a section, for hints and empty states. */
export function SosHint({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-sm text-muted", className)}>{children}</p>;
}

/**
 * A full-screen card to hold up to someone: a driver, a medic, a passer-by. Escape or Close ends it.
 * The screen is kept awake while it shows, where the browser allows.
 */
export function FullScreenCard({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const tx = useTranslations();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock
      ?.request("screen")
      .then((l) => (lock = l))
      .catch(() => undefined);
    return () => {
      window.removeEventListener("keydown", onKey);
      void lock?.release().catch(() => undefined);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-surface p-6 text-ink">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-6 text-center">{children}</div>
      <button type="button" onClick={onClose} className="mx-auto mt-6 inline-flex min-h-14 w-full max-w-sm items-center justify-center gap-2 rounded-2xl border border-border bg-surface-2 text-lg font-medium" autoFocus>
        <X className="size-5" aria-hidden /> {tx("common.close")}
      </button>
    </div>
  );
}
