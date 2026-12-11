"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { TRANSPORT_OPTIONS } from "@/lib/transport";
import { cn } from "@/lib/utils";
import { Field, Input } from "@/components/ui/input";

/** "How do I get here?" — icon select + optional short note. Used in country and city forms. */
export function TransportField({
  value,
  onChange,
  noteProps,
  isFirst,
  previousStop,
  noteLabel,
  notePlaceholder,
  children,
}: {
  noteLabel?: string;
  notePlaceholder?: string;
  /** More fields for the leg, between the mode and the note. */
  children?: React.ReactNode;
  value: string | null | undefined;
  onChange: (v: string | null) => void;
  noteProps: React.ComponentProps<"input">;
  isFirst?: boolean;
  previousStop?: string | null;
}) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-2">
      <Field label={t("transport.howHere")} hint={isFirst ? t("transport.firstStopHint") : previousStop ? t("transport.fromPreviousNamed", { place: previousStop }) : t("transport.fromPrevious")}>
        <div role="radiogroup" aria-label={t("transport.mode")} className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
          {TRANSPORT_OPTIONS.map((o) => {
            const active = value === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(active ? null : o.value)}
                className={cn(
                  "flex h-14 flex-col items-center justify-center gap-1 rounded-xl border text-[11px] font-medium transition-colors",
                  active ? "border-ink bg-ink text-bg" : "border-border bg-surface text-ink/80 hover:border-ink/30",
                )}
              >
                <o.icon className={cn("size-4", !active && "text-accent")} />
                {o.label}
              </button>
            );
          })}
        </div>
      </Field>
      {children}
      <Input aria-label={noteLabel ?? tr("transport.note")} placeholder={notePlaceholder ?? tr("transport.optionalNotePlaceholder")} maxLength={noteProps.maxLength ?? 160} {...noteProps} />
    </div>
  );
}
