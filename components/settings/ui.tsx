"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

/**
 * The one layout every Settings section uses: a header row (icon, title, one-line description, status
 * chip), then one column of rows at most ~720px wide. Rows put the label and helper text on the left and
 * the control on the right, separated by hairlines; on phones the control goes under the label.
 */
export function SettingsSection({ id, icon: Icon, title, description, status, children, danger }: { id: string; icon: LucideIcon; title: string; description: string; status?: React.ReactNode; children: React.ReactNode; danger?: boolean }) {
  return (
    <section id={id} data-settings-section={id} aria-labelledby={`${id}-title`} className={cn("card max-w-[720px] scroll-mt-24 p-5 sm:p-6", danger && "border-danger/60")}>
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", danger ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent")}>
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-lg font-semibold leading-tight">
              {title}
            </h2>
            <p className="mt-0.5 text-sm text-muted">{description}</p>
          </div>
        </div>
        {status ? <div className="shrink-0">{status}</div> : null}
      </header>
      <div className="mt-4 flex flex-col">{children}</div>
    </section>
  );
}

/** One setting. `full` puts the control under the label at full width (lists, charts, tables). */
export function SettingRow({ id, label, hint, htmlFor, error, full, children, className }: { id?: string; label: React.ReactNode; hint?: React.ReactNode; htmlFor?: string; error?: string | null; full?: boolean; children?: React.ReactNode; className?: string }) {
  const Label = htmlFor ? "label" : "div";
  return (
    <div id={id} className={cn("settings-row scroll-mt-24 border-t border-border py-3.5 first:border-t-0 first:pt-0 [&+&]:border-t", full ? "flex flex-col gap-3" : "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6", className)}>
      <div className="min-w-0 sm:max-w-[400px]">
        <Label {...(htmlFor ? { htmlFor } : {})} className="block text-sm font-medium">
          {label}
        </Label>
        {hint ? <div className="mt-0.5 text-xs text-muted">{hint}</div> : null}
        {error ? (
          <p className="mt-1 text-xs text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      {children !== undefined ? <div className={cn(full ? "w-full" : "flex shrink-0 items-center gap-2 sm:justify-end")}>{children}</div> : null}
    </div>
  );
}

/** A small heading that groups rows inside a section (AI → Limits, Models…). */
export function SettingsSubheading({ children, first }: { children: React.ReactNode; first?: boolean }) {
  return <h3 className={cn("pb-1 text-xs font-semibold uppercase tracking-wide text-muted", first ? "pt-0" : "mt-3 border-t border-border pt-5")}>{children}</h3>;
}

const OPEN_KEY = (id: string) => `atlas.settings.open.${id}`;
const listeners = new Set<() => void>();

/** Remembered per browser: whether a collapsible block was left open. */
function useRemembered(id: string, fallback: boolean): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => {
      const v = localStorage.getItem(OPEN_KEY(id));
      return v === null ? fallback : v === "1";
    },
    () => fallback,
  );
  return [
    value,
    (v) => {
      localStorage.setItem(OPEN_KEY(id), v ? "1" : "0");
      listeners.forEach((l) => l());
    },
  ];
}

/** A long sub-area (chart, list, log) that folds away to one summary line. The open state is remembered. */
export function Collapsible({ id, title, summary, children, defaultOpen = false, className }: { id: string; title: React.ReactNode; summary?: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useRemembered(id, defaultOpen);
  const bodyId = useId();
  return (
    <div className={cn("rounded-xl border border-border", className)}>
      <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-start text-sm hover:bg-surface-2">
        <span className="min-w-0">
          <span className="font-medium">{title}</span>
          {!open && summary ? <span className="ms-2 text-muted">{summary}</span> : null}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div id={bodyId} className="border-t border-border p-3">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** The red "Danger" row at the bottom of a section: destructive actions live only here or in the Danger zone. */
export function DangerRow({ id, label, hint, children }: { id?: string; label: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <SettingRow id={id} label={<span className="text-danger">{label}</span>} hint={hint} className="mt-2 border-t border-danger/30">
      {children}
    </SettingRow>
  );
}

const TONES = {
  ok: "bg-visited-soft text-visited",
  warn: "bg-planned-soft text-ink",
  danger: "bg-danger-soft text-danger",
  muted: "bg-surface-2 text-muted",
} as const;

/** The status chip in a section header or a row: "On", "2 issues", "Configured ✓". */
export function StatusChip({ tone = "muted", children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={cn("inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11px] font-medium", TONES[tone])}>{children}</span>;
}

/** The same empty / status line everywhere ("No active share links"). */
export function EmptyState({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("rounded-xl bg-surface-2 px-3 py-2.5 text-sm text-muted", className)}>{children}</p>;
}

/** The small "Saved ✓" toast every autosaving control shows, with Undo where it makes sense. */
export function savedToast(undo?: () => void | Promise<void>) {
  toast.success(tr("settings.saved"), undo ? { action: { label: tr("settings.ui.undo"), onClick: () => void undo() }, duration: 5000 } : { duration: 1800 });
}

/** Run a save; toast "Saved ✓" or the error. Returns whether it worked. */
export async function autosave(run: () => Promise<{ ok: boolean; error?: string }>, undo?: () => void | Promise<void>) {
  const res = await run();
  if (!res.ok) {
    toast.error(res.error ?? tr("settings.ui.couldntSave"));
    return false;
  }
  savedToast(undo);
  return true;
}

/**
 * A text or number field that saves on blur or Enter, with the error shown under it. `validate` returns
 * an error message or null; nothing is saved while it fails or when the value hasn't changed.
 */
export function BlurField({ id, value, onCommit, validate, className, inputClassName, ...props }: Omit<React.ComponentProps<"input">, "value" | "onChange" | "onBlur"> & { id: string; value: string; onCommit: (v: string) => Promise<{ ok: boolean; error?: string }>; validate?: (v: string) => string | null; inputClassName?: string }) {
  const tx = useTranslations();
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => {
      setDraft(value);
      setSaved(value);
    }, 0);
    return () => clearTimeout(t);
  }, [value]);
  const commit = async (next = draft) => {
    if (next === saved) return setError(null);
    const problem = validate?.(next) ?? null;
    setError(problem);
    if (problem) return;
    const before = saved;
    const res = await onCommit(next);
    if (!res.ok) return setError(res.error ?? tx("settings.ui.couldntSave"));
    setSaved(next);
    savedToast(async () => {
      const back = await onCommit(before);
      if (back.ok) {
        setDraft(before);
        setSaved(before);
      }
    });
  };
  // Dates and times come from the app's own pickers, which save as soon as a value is picked.
  if (props.type === "date" || props.type === "time") {
    return (
      <div className={cn("flex flex-col gap-1", className)}>
        <Input
          id={id}
          {...props}
          required={props.required ?? props.type === "time"}
          value={draft}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            void commit(e.target.value);
          }}
          className={inputClassName}
        />
        {error ? (
          <p id={`${id}-error`} className="text-xs text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <input
        id={id}
        {...props}
        value={draft}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === "Escape") {
            setDraft(saved);
            setError(null);
          }
        }}
        className={cn(
          "h-10 w-full min-w-0 rounded-[10px] border border-border bg-surface px-3 text-sm text-ink outline-none transition-[border-color,box-shadow] focus-visible:border-accent focus-visible:ring-4 focus-visible:ring-ring/30 aria-invalid:border-danger max-md:h-11 max-md:text-base",
          inputClassName,
        )}
      />
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Control widths: selects at most 320px, number inputs at most 160px. */
export const SELECT_W = "w-full sm:w-[320px] max-w-[320px]";
export const NUMBER_W = "w-full sm:w-[160px] max-w-[160px]";

/** A segmented control (radio group) that autosaves through `onChange`. */
export function Segmented<T extends string>({ id, value, options, onChange, label }: { id?: string; value: T; options: { value: T; label: string; icon?: LucideIcon }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div id={id} role="radiogroup" aria-label={label} className="inline-flex flex-wrap rounded-xl border border-border bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => value !== o.value && onChange(o.value)}
          className={cn("flex h-8 items-center gap-1.5 rounded-[10px] px-3 text-sm text-muted transition-colors hover:text-ink", value === o.value && "bg-ink text-bg hover:text-bg")}
        >
          {o.icon ? <o.icon className="size-4" /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}
