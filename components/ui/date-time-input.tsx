"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { DatePicker } from "@/components/forms/date-picker";
import { TimePicker } from "@/components/forms/time-picker";
import { HIDDEN_NATIVE, emitValue, fakeBlur, useMergedRef, watchValue } from "./native-bridge";

type InputProps = React.ComponentProps<"input">;

/**
 * Keeps a hidden text input as the form's field (so `register`, `name`, `required`, `defaultValue` and a
 * controlled `value`/`onChange` keep working) and hands the visible picker the value and a setter.
 */
function useBridge({ ref, value, defaultValue, onBlur }: Pick<InputProps, "ref" | "value" | "defaultValue" | "onBlur">) {
  const input = React.useRef<HTMLInputElement | null>(null);
  const trigger = React.useRef<HTMLButtonElement | null>(null);
  const controlled = value !== undefined;
  const [own, setOwn] = React.useState(() => String(defaultValue ?? ""));
  const sync = React.useCallback(() => input.current && setOwn(input.current.value), []);
  React.useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    sync();
    const undo = watchValue(el, sync);
    el.focus = (o?: FocusOptions) => trigger.current?.focus(o);
    const form = el.form;
    const onReset = () => setTimeout(sync);
    form?.addEventListener("reset", onReset);
    return () => {
      undo();
      delete (el as Partial<HTMLInputElement>).focus;
      form?.removeEventListener("reset", onReset);
    };
  }, [sync]);
  const current = controlled ? String(value ?? "") : own;
  const set = (v: string) => {
    if (!input.current) return;
    emitValue(input.current, v);
    if (!controlled) setOwn(v);
  };
  // The picker closing counts as leaving the field, which is when `register` marks it touched.
  const onOpenChange = (open: boolean) => {
    if (!open && input.current) onBlur?.(fakeBlur(input.current));
  };
  const refs = useMergedRef(input, ref);
  return { input, trigger, current, set, onOpenChange, refs };
}

function Hidden({ refs, props }: { refs: (n: HTMLInputElement | null) => void; props: Omit<InputProps, "ref"> }) {
  // A date or time range means nothing to the hidden text field; the picker enforces it.
  const rest = { ...props };
  delete rest.min;
  delete rest.max;
  delete rest.step;
  delete rest.list;
  return <input ref={refs} type="text" {...rest} tabIndex={-1} aria-hidden data-native-bridge="" className={HIDDEN_NATIVE} />;
}

/** `<Input type="date">`: the app's calendar in place of the browser's. */
export function DateInput({ className, ref, value, defaultValue, onBlur, id, min, max, disabled, required, autoFocus, placeholder, "aria-label": ariaLabel, "aria-describedby": ariaDescribedby, "aria-invalid": ariaInvalid, ...props }: InputProps) {
  const b = useBridge({ ref, value, defaultValue, onBlur });
  return (
    <div data-slot="date-input" className={cn("relative inline-flex h-10 w-full min-w-0 max-md:h-11", className)}>
      <DatePicker
        id={id}
        value={/^\d{4}-\d{2}-\d{2}$/.test(b.current) ? b.current : ""}
        onChange={b.set}
        min={typeof min === "string" ? min : undefined}
        max={typeof max === "string" ? max : undefined}
        clearable={!required}
        disabled={disabled}
        invalid={ariaInvalid === true || ariaInvalid === "true"}
        pattern=""
        placeholder={placeholder}
        triggerRef={b.trigger}
        onOpenChange={b.onOpenChange}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedby}
        className="h-full max-md:h-full"
      />
      <Hidden refs={b.refs} props={{ ...props, ...(value !== undefined ? { value, readOnly: !props.onChange } : { defaultValue }), disabled, required }} />
    </div>
  );
}

/** `<Input type="time">`: the app's clock in place of the browser's. `step` stays in seconds, as on the input. */
export function TimeInput({ className, ref, value, defaultValue, onBlur, id, step, disabled, required, autoFocus, placeholder, "aria-label": ariaLabel, "aria-describedby": ariaDescribedby, "aria-invalid": ariaInvalid, ...props }: InputProps) {
  const b = useBridge({ ref, value, defaultValue, onBlur });
  return (
    <div data-slot="time-input" className={cn("relative inline-flex h-10 w-full min-w-0 max-md:h-11", className)}>
      <TimePicker
        id={id}
        value={b.current.slice(0, 5)}
        onChange={b.set}
        step={step ? Number(step) / 60 : 1}
        clearable={!required}
        disabled={disabled}
        invalid={ariaInvalid === true || ariaInvalid === "true"}
        placeholder={placeholder}
        triggerRef={b.trigger}
        onOpenChange={b.onOpenChange}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedby}
        className="h-full max-md:h-full"
      />
      <Hidden refs={b.refs} props={{ ...props, ...(value !== undefined ? { value, readOnly: !props.onChange } : { defaultValue }), disabled, required }} />
    </div>
  );
}
