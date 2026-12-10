import * as React from "react";
import { cn } from "@/lib/utils";
import { controlClass } from "./control";
import { DateInput, TimeInput } from "./date-time-input";

export { controlClass };
export { NativeSelect } from "./select";

/**
 * A text field. `type="date"` and `type="time"` open the app's own calendar and clock instead of the
 * browser's, with the same props (`value`/`onChange`, `register`, `min`, `max`, `step`, `required`).
 */
export function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  if (type === "date") return <DateInput className={className} {...props} />;
  if (type === "time") return <TimeInput className={className} {...props} />;
  return <input type={type} data-slot="input" className={cn(controlClass, "h-10 max-md:h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(controlClass, "min-h-24 py-2.5 leading-relaxed", className)} {...props} />;
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label data-slot="label" className={cn("text-[13px] font-medium text-ink/90", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  error?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
