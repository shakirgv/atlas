"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/types";
import { RichTextEditor } from "./rich-text-editor";

/** Notes in a formatted-text editor, saved automatically. */
export function NotesEditor({ initial, onSave, placeholder }: { initial: string | null; onSave: (v: string) => Promise<ActionResult>; placeholder?: string }) {
  const tx = useTranslations();
  const [value, setValue] = useState(initial ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const last = useRef(initial ?? "");

  useEffect(() => {
    if (value === last.current) return;
    const t = setTimeout(async () => {
      setState("saving");
      const res = await onSave(value);
      if (!res.ok) {
        toast.error(res.error);
        setState("idle");
        return;
      }
      last.current = value;
      setState("saved");
    }, 800);
    return () => clearTimeout(t);
  }, [value, onSave]);

  return (
    <div className="card relative flex flex-col gap-3 p-4 sm:p-5">
      <span className="absolute right-4 top-5 flex items-center gap-1.5 text-xs text-muted sm:right-5 sm:top-6" aria-live="polite">
        {state === "saving" && (
          <>
            <Loader2 className="size-3.5 animate-spin" /> {tx("common.saving")}
          </>
        )}
        {state === "saved" && (
          <>
            <Check className="size-3.5 text-visited" /> {tx("common.saved")}
          </>
        )}
      </span>
      <RichTextEditor
        value={value}
        onChange={setValue}
        ariaLabel={tx("common.notes")}
        placeholder={placeholder ?? tx("notesEditor.placeholder")}
        className="[&_[role=toolbar]]:pr-20"
        contentClassName="min-h-72 rounded-xl bg-surface-2 px-3 py-2.5 focus:bg-surface focus:ring-4 focus:ring-ring/30"
      />
    </div>
  );
}
