"use client";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Drawer } from "vaul";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/hooks/use-media-query";
import { controlClass } from "./control";
import { Popover, PopoverAnchor, PopoverContent } from "./popover";
import { HIDDEN_NATIVE, emitValue, fakeBlur, useMergedRef, watchValue } from "./native-bridge";

type Opt = { value: string; label: string; disabled: boolean; group?: string };
type Snap = { key: string; options: Opt[]; value: string };

function read(sel: HTMLSelectElement): Snap {
  const options: Opt[] = [];
  for (const o of Array.from(sel.options)) {
    if (o.hidden) continue;
    const g = o.parentElement instanceof HTMLOptGroupElement ? o.parentElement : null;
    options.push({ value: o.value, label: o.label || o.text, disabled: o.disabled || Boolean(g?.disabled), group: g?.label });
  }
  const value = sel.value;
  return { key: `${value}\u0000${options.map((o) => `${o.value}\u0001${o.label}\u0001${o.disabled ? 1 : 0}\u0001${o.group ?? ""}`).join("\u0002")}`, options, value };
}

/** Type-to-jump, as in a native select: letters typed within half a second build one search. */
function useTypeahead() {
  const buf = React.useRef("");
  const timer = React.useRef<number | undefined>(undefined);
  return (key: string, options: Opt[], from: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => (buf.current = ""), 500);
    buf.current += key.toLowerCase();
    const q = buf.current.length > 1 && new Set(buf.current).size === 1 ? key.toLowerCase() : buf.current;
    const start = q.length === 1 ? from + 1 : from;
    for (let i = 0; i < options.length; i++) {
      const o = options[(start + i) % options.length]!;
      if (!o.disabled && o.label.trim().toLowerCase().replace(/^[^\p{L}\p{N}]+/u, "").startsWith(q)) return (start + i) % options.length;
    }
    return -1;
  };
}

const textOf = (n: React.ReactNode): string =>
  typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : React.isValidElement<{ children?: React.ReactNode }>(n) ? textOf(n.props.children) : "";

/** The options as the server sees them, so the first paint already shows the chosen label. */
function fromChildren(children: React.ReactNode, group?: string, out: Opt[] = []): Opt[] {
  React.Children.forEach(children, (c) => {
    if (!React.isValidElement<{ children?: React.ReactNode; value?: unknown; label?: string; disabled?: boolean; hidden?: boolean }>(c)) return;
    if (c.type === "option") {
      if (!c.props.hidden) out.push({ value: String(c.props.value ?? textOf(c.props.children)), label: c.props.label ?? textOf(c.props.children), disabled: Boolean(c.props.disabled), group });
    } else if (c.type === "optgroup") fromChildren(c.props.children, c.props.label, out);
    else if (c.type === React.Fragment) fromChildren(c.props.children, group, out);
  });
  return out;
}

function step(options: Opt[], from: number, dir: 1 | -1) {
  for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i]!.disabled) return i;
  return from;
}

function OptionList({ id, options, value, active, setActive, onChoose, onClose, big }: { id: string; options: Opt[]; value: string; active: number; setActive: (i: number) => void; onChoose: (v: string) => void; onClose: () => void; big?: boolean }) {
  const list = React.useRef<HTMLDivElement>(null);
  const typeahead = useTypeahead();
  React.useEffect(() => {
    list.current?.focus({ preventScroll: true });
  }, []);
  React.useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const first = options.findIndex((o) => !o.disabled);
  const last = options.findLastIndex((o) => !o.disabled);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const go = (i: number) => (e.preventDefault(), setActive(i));
    switch (e.key) {
      case "ArrowDown":
        return go(active < 0 ? first : step(options, active, 1));
      case "ArrowUp":
        return go(active < 0 ? last : step(options, active, -1));
      case "Home":
        return go(first);
      case "End":
        return go(last);
      case "PageDown":
        return go(Math.min(last, step(options, Math.min(options.length - 1, active + 9), 1)));
      case "PageUp":
        return go(Math.max(first, step(options, Math.max(0, active - 9), -1)));
      case "Enter":
      case " ":
        e.preventDefault();
        if (active >= 0 && !options[active]!.disabled) onChoose(options[active]!.value);
        return;
      case "Tab":
        return onClose();
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const i = typeahead(e.key, options, active);
      if (i >= 0) go(i);
    }
  };
  return (
    <div
      ref={list}
      id={id}
      role="listbox"
      tabIndex={-1}
      aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
      onKeyDown={onKeyDown}
      className={cn("scrollbar-soft overflow-y-auto overscroll-contain outline-none", big ? "max-h-[min(70dvh,560px)] px-2 pb-2" : "max-h-72 p-1")}
    >
      {options.map((o, i) => {
        const header = o.group && o.group !== options[i - 1]?.group;
        const selected = o.value === value;
        return (
          <React.Fragment key={`${o.group ?? ""}-${o.value}-${i}`}>
            {header && <div className={cn("px-2.5 pb-1 text-xs font-medium uppercase tracking-wider text-muted", i > 0 ? "pt-3" : "pt-1.5")}>{o.group}</div>}
            <div
              id={`${id}-${i}`}
              data-index={i}
              role="option"
              aria-selected={selected}
              aria-disabled={o.disabled || undefined}
              data-active={i === active || undefined}
              onPointerMove={() => !o.disabled && i !== active && setActive(i)}
              onClick={() => !o.disabled && onChoose(o.value)}
              className={cn(
                "flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors data-[active]:bg-ink/5 dark:data-[active]:bg-white/5 aria-disabled:cursor-default aria-disabled:opacity-45",
                big ? "min-h-12 text-base" : "min-h-9 py-1.5",
                selected && "font-medium",
              )}
            >
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              <Check className={cn("size-4 shrink-0 text-accent", !selected && "invisible")} aria-hidden />
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

/**
 * The app's select. Write it like a native `<select>` (with `<option>` and `<optgroup>` children, `value`
 * and `onChange`, or `{...register("x")}`): a hidden native select keeps the form behaviour, and what the
 * person sees is the app's own list, in a popover on desktop and a bottom sheet on phones.
 * `variant="ghost"` drops the field frame for toolbars and overlays.
 */
export function NativeSelect({
  className,
  triggerClassName,
  variant = "field",
  children,
  ref,
  id,
  disabled,
  autoFocus,
  title,
  onBlur,
  onFocus,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  "aria-describedby": ariaDescribedby,
  "aria-invalid": ariaInvalid,
  ...props
}: React.ComponentProps<"select"> & { triggerClassName?: string; variant?: "field" | "ghost" }) {
  const t = useTranslations();
  const sel = React.useRef<HTMLSelectElement | null>(null);
  const selRef = useMergedRef(sel, ref);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const [snap, setSnap] = React.useState<Snap>(() => {
    const options = fromChildren(children);
    const v = props.value ?? props.defaultValue;
    return { key: "", options, value: v == null ? (options.find((o) => !o.disabled)?.value ?? "") : String(v) };
  });
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const [title_, setTitle] = React.useState("");
  const desktop = useIsDesktop();
  const listId = React.useId();

  const sync = React.useCallback(() => {
    if (!sel.current) return;
    const next = read(sel.current);
    setSnap((prev) => (prev.key === next.key ? prev : next));
  }, []);
  // Children or a controlled value changed: read the native select again (a no-op when nothing moved).
  React.useLayoutEffect(sync);
  React.useLayoutEffect(() => {
    const s = sel.current;
    if (!s) return;
    const undo = watchValue(s, sync);
    // Focusing the field (a form library jumping to an error) focuses the visible trigger.
    s.focus = (o?: FocusOptions) => trigger.current?.focus(o);
    const form = s.form;
    const onReset = () => setTimeout(sync);
    form?.addEventListener("reset", onReset);
    return () => {
      undo();
      delete (s as Partial<HTMLSelectElement>).focus;
      form?.removeEventListener("reset", onReset);
    };
  }, [sync]);

  const current = snap.options.find((o) => o.value === snap.value);
  const show = (next: boolean) => {
    if (next) {
      setActive(Math.max(0, snap.options.findIndex((o) => o.value === snap.value)));
      const label = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent : null;
      setTitle(ariaLabel ?? label ?? "");
    }
    setOpen(next);
  };
  const choose = (v: string) => {
    setOpen(false);
    trigger.current?.focus();
    const s = sel.current;
    if (!s || s.value === v) return;
    emitValue(s, v);
    sync();
  };
  const typeahead = useTypeahead();
  const onTriggerKey = (e: React.KeyboardEvent) => {
    if (open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || (e.altKey && e.key === "ArrowDown")) {
      e.preventDefault();
      show(true);
    } else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const i = typeahead(e.key, snap.options, snap.options.findIndex((o) => o.value === snap.value));
      if (i >= 0) choose(snap.options[i]!.value);
    }
  };

  const button = (
    <button
      ref={trigger}
      id={id}
      type="button"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      aria-describedby={ariaDescribedby}
      aria-invalid={ariaInvalid}
      disabled={disabled}
      autoFocus={autoFocus}
      title={title}
      data-slot="select-trigger"
      onClick={() => show(!open)}
      onKeyDown={onTriggerKey}
      onFocus={onFocus as unknown as React.FocusEventHandler<HTMLButtonElement>}
      onBlur={() => !open && sel.current && onBlur?.(fakeBlur(sel.current))}
      className={cn(
        variant === "field"
          ? cn(controlClass, "flex h-10 items-center justify-between gap-2 text-start max-md:h-11")
          : "inline-flex h-8 max-w-full items-center gap-1 rounded-md px-1.5 text-start text-xs outline-none focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50",
        triggerClassName,
      )}
    >
      <span className={cn("min-w-0 flex-1 truncate", current?.disabled && "text-muted/80")}>{current?.label ?? " "}</span>
      <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform duration-150", variant === "ghost" && "size-3.5 text-current opacity-70", open && "rotate-180")} aria-hidden />
    </button>
  );

  const list = <OptionList id={listId} options={snap.options} value={snap.value} active={active} setActive={setActive} onChoose={choose} onClose={() => show(false)} big={!desktop} />;

  return (
    <div data-slot="select" className={cn("relative", variant === "ghost" && "inline-flex", className)}>
      {desktop ? (
        <Popover open={open} onOpenChange={show}>
          <PopoverAnchor asChild>{button}</PopoverAnchor>
          <PopoverContent
            align="start"
            sideOffset={6}
            className="w-auto min-w-(--radix-popover-trigger-width) max-w-[min(420px,calc(100vw-24px))] overflow-hidden rounded-xl p-0"
            onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => (e.preventDefault(), trigger.current?.focus())}
            onInteractOutside={(e) => trigger.current?.contains(e.target as Node) && e.preventDefault()}
          >
            {list}
          </PopoverContent>
        </Popover>
      ) : (
        <>
          {button}
          <Drawer.Root open={open} onOpenChange={show}>
            <Drawer.Portal>
              <Drawer.Overlay className="fixed inset-0 z-50 bg-overlay" />
              <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-[22px] bg-surface pb-[env(safe-area-inset-bottom)] outline-none">
                <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-border" aria-hidden />
                <Drawer.Title className={cn("px-4 pb-2 pt-3 text-center text-sm font-semibold", !title_ && "sr-only")}>{title_ || t("datePicker.choose")}</Drawer.Title>
                <Drawer.Description className="sr-only">{title_ || t("datePicker.choose")}</Drawer.Description>
                {list}
              </Drawer.Content>
            </Drawer.Portal>
          </Drawer.Root>
        </>
      )}
      {/* After the button, so a wrapping <label> focuses the button, not this. */}
      <select ref={selRef} {...props} disabled={disabled} tabIndex={-1} aria-hidden data-native-bridge="" className={HIDDEN_NATIVE}>
        {children}
      </select>
    </div>
  );
}
