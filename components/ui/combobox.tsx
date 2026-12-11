"use client";
import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { controlClass } from "@/components/ui/input";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type ComboOption = { value: string; label: string; /** Shown before the label, such as a flag. */ prefix?: React.ReactNode };

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * A select that opens a list in a popover. Arrow keys, Enter and Escape work; with more than
 * `searchAbove` options it gets a search box that ignores case and accents.
 */
export function Combobox({
  id,
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyText,
  searchAbove = 8,
  disabled,
  invalid,
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: ComboOption[];
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  searchAbove?: number;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const listId = React.useId();
  const current = options.find((o) => o.value === value);
  const byValue = React.useMemo(() => new Map(options.map((o) => [o.value, o])), [options]);
  const searchable = options.length > searchAbove;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-invalid={invalid || undefined}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(controlClass, "flex h-10 items-center justify-between gap-2 text-start max-md:h-11", className)}
        >
          <span className={cn("flex min-w-0 items-center gap-2", !current && "text-muted/80")}>
            {current?.prefix}
            <span className="truncate">{current?.label ?? placeholder}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-56 overflow-hidden p-0">
        <Command
          filter={(v, search) => {
            const o = byValue.get(v);
            return o && fold(o.label).includes(fold(search.trim())) ? 1 : 0;
          }}
        >
          {/* Short lists keep the input for the keyboard (it takes focus, so the arrow keys work) but hide it. */}
          <div className={searchable ? undefined : "sr-only"}>
            <CommandInput placeholder={searchPlaceholder} aria-label={searchPlaceholder} className="h-11" />
          </div>
          <CommandList id={listId} className="max-h-64">
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.value}
                  onSelect={() => {
                    setOpen(false);
                    if (o.value !== value) onChange(o.value);
                  }}
                >
                  {o.prefix && <span className="shrink-0 text-base leading-none">{o.prefix}</span>}
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  <Check className={cn("shrink-0", o.value === value ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
