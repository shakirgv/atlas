"use client";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { savePrefs } from "@/actions/settings";
import { mergePrefs, type Prefs, type PrefsPatch } from "@/lib/prefs";
import { savedToast } from "./ui";

/**
 * The preferences a Settings page edits, saved one change at a time with "Saved ✓" and Undo.
 * The page shows the change at once and puts it back if the save fails.
 */
export function usePrefs(initial: Prefs) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(initial);
  const write = async (patch: PrefsPatch, undo: PrefsPatch | null, quiet = false) => {
    const before = prefs;
    setPrefs((p) => mergePrefs(p, patch));
    const res = await savePrefs(patch);
    if (!res.ok) {
      setPrefs(before);
      toast.error(res.error);
      return { ok: false as const, error: res.error };
    }
    setPrefs(res.data);
    router.refresh();
    if (!quiet) savedToast(undo ? () => void write(undo, null, true).then(() => toast.success(tr("common.undone"))) : undefined);
    return { ok: true as const };
  };
  /** Saves `patch`; Undo puts back `undo` (the same keys with their old values). */
  const save = (patch: PrefsPatch, undo?: PrefsPatch) => write(patch, undo ?? null);
  /** For BlurField: it shows its own toast and calls again with the old value on Undo. */
  const commit = async (patch: PrefsPatch) => {
    const before = prefs;
    setPrefs((p) => mergePrefs(p, patch));
    const res = await savePrefs(patch);
    if (!res.ok) {
      setPrefs(before);
      return { ok: false, error: res.error };
    }
    setPrefs(res.data);
    router.refresh();
    return { ok: true };
  };
  return { prefs, save, commit };
}
