"use client";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { fallbackNote } from "@/lib/video/encode";
import { formatSecondsLeft, secondsLeft } from "@/lib/video/timeline";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type VideoExportState =
  /** Getting ready: loading tiles or images. `fraction` is 0–1 when known. */
  | { phase: "preparing"; label: string; fraction?: number }
  | { phase: "rendering"; frame: number; total: number; elapsedMs: number };

/** Progress for a frame-by-frame video export: "Rendering frame 412 / 900", time left and Cancel. */
export function VideoExportProgress({ state, fallback, onCancel, className }: { state: VideoExportState; fallback?: boolean; onCancel?: () => void; className?: string }) {
  const t = useTranslations();
  const rendering = state.phase === "rendering";
  const fraction = rendering ? state.frame / state.total : (state.fraction ?? 0);
  return (
    <div className={cn("rounded-xl border border-border bg-surface/95 p-3 text-ink shadow-lift backdrop-blur", className)} role="status" aria-live="polite" data-testid="video-progress">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="num text-sm">{rendering ? t("video.renderingFrame", { frame: state.frame, total: state.total }) : state.label}</p>
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel} className="-my-1 -mr-1 h-7 px-2">
            <X /> {t("common.cancel")}
          </Button>
        )}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink/10">
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(fraction * 100)}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted">{rendering ? formatSecondsLeft(secondsLeft(state.frame, state.total, state.elapsedMs)) : t("video.startsWhenLoaded")}</p>
      {fallback && <p className="mt-1.5 text-xs text-muted">{fallbackNote()}</p>}
    </div>
  );
}
