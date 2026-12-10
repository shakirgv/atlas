"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, Link2, Loader2, NotebookPen, X } from "lucide-react";
import { extractInspiration, saveInspiration } from "@/actions/inspiration";
import { createClient } from "@/lib/supabase/client";
import { BUCKETS } from "@/lib/config";
import { processImage } from "@/lib/upload";
import { AUDIO_NOTE, detectSource, firstUrl, INSTAGRAM_HINT } from "@/lib/inspiration/model";
import type { BoardView, CityOption, TripOption } from "@/lib/inspiration/view";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";

export type AddMode = "link" | "screenshot" | "note";
export type AddPrefill = { mode?: AddMode; url?: string | null; text?: string | null; title?: string | null; file?: File | null; tripId?: string | null; cityId?: string | null };

/** Runs extraction after a save, and says what happened. Shared by the dialog and "Find places again". */
export async function runExtractionToast(id: string, router: ReturnType<typeof useRouter>) {
  const t = toast.loading("Reading places…");
  const res = await extractInspiration(id);
  toast.dismiss(t);
  router.refresh();
  if (!res.ok) return toast.error(res.error);
  const o = res.data;
  if (o.state === "done") toast.success(o.count ? `${o.count === 1 ? "1 place" : `${o.count} places`} to review. Nothing is added until you click.` : (o.note ?? "No new places found."));
  else toast.message(o.note ?? "Saved without AI. Add places by hand.");
}

export function AddInspirationDialog({
  open,
  onOpenChange,
  prefill,
  trips,
  cities,
  boards,
  aiReady,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  prefill: AddPrefill | null;
  trips: TripOption[];
  cities: CityOption[];
  boards: BoardView[];
  aiReady: boolean;
  onSaved?: (id: string) => void;
}) {
  const router = useRouter();
  const ws = useWorkspace();
  const [mode, setMode] = useState<AddMode>("link");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [tripId, setTripId] = useState("");
  const [cityId, setCityId] = useState("");
  const [boardId, setBoardId] = useState("");
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  // Each opening starts from the prefill (a share, a paste, the page it was opened from).
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const p = prefill ?? {};
      const link = p.url ?? firstUrl(p.text) ?? "";
      setMode(p.mode ?? (p.file ? "screenshot" : link || !p.text ? "link" : "note"));
      setUrl(link);
      // Shared text that is more than the link itself (a TikTok or Instagram caption) is kept as the caption.
      const extra = (p.text ?? "").replace(link, "").trim();
      setCaption(link && extra ? extra : "");
      setNote(!link && p.text ? p.text : "");
      setFile(p.file ?? null);
      setTripId(p.tripId ?? "");
      setCityId(p.cityId ?? "");
      setBoardId("");
    }, 0);
    return () => clearTimeout(t);
  }, [open, prefill]);

  useEffect(() => {
    if (!file) return;
    const u = URL.createObjectURL(file);
    const t = setTimeout(() => setPreview(u), 0);
    return () => {
      clearTimeout(t);
      URL.revokeObjectURL(u);
      setPreview(null);
    };
  }, [file]);

  const source = url ? detectSource(url) : null;
  const tripCities = cities.filter((c) => !tripId || c.tripId === tripId);

  const pickFile = (f: File | null | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/") && !/\.(heic|heif)$/i.test(f.name)) return toast.error("That isn't an image.");
    setFile(f);
    setMode("screenshot");
  };

  const submit = () =>
    start(async () => {
      let imagePath: string | null = null;
      if (mode === "screenshot") {
        if (!file) return void toast.error("Add a screenshot first");
        try {
          // Same pipeline as memory photos: resized WebP, EXIF and GPS stripped, private bucket.
          const img = await processImage(file, "photo");
          imagePath = `${ws.userId}/inspiration/uploads/${crypto.randomUUID()}.webp`;
          const up = await createClient().storage.from(BUCKETS.photos).upload(imagePath, img.full, { contentType: "image/webp" });
          if (up.error) throw new Error(up.error.message);
        } catch (e) {
          return void toast.error(e instanceof Error ? e.message : "Upload failed");
        }
      }
      const common = { tripId: tripId || null, cityId: cityId || null, boardId: boardId || null, tags: [] };
      const res =
        mode === "link"
          ? await saveInspiration({ type: "link", url, note: note || null, caption: caption || null, ...common })
          : mode === "screenshot"
            ? await saveInspiration({ type: "screenshot", imagePath: imagePath!, note: note || null, ...common })
            : await saveInspiration({ type: "note", note, ...common });
      if (!res.ok) return void toast.error(res.error);
      onOpenChange(false);
      onSaved?.(res.data.id);
      if (res.data.hint) toast.message(res.data.hint);
      else toast.success("Saved to Inspiration");
      router.refresh();
      if (aiReady) await runExtractionToast(res.data.id, router);
    });

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(o) => !pending && onOpenChange(o)}
      title="Add inspiration"
      description="A link, a screenshot or a note. Places found in it wait for your review: nothing is added on its own."
      className="sm:max-w-lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending || (mode === "link" ? !url.trim() : mode === "note" ? !note.trim() : !file)}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Save
          </Button>
        </>
      }
    >
      <div
        className="flex flex-col gap-4"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          pickFile(e.dataTransfer.files[0]);
        }}
      >
        <Segmented<AddMode>
          value={mode}
          onChange={setMode}
          options={[
            { value: "link", label: "Link", icon: <Link2 /> },
            { value: "screenshot", label: "Screenshot", icon: <ImagePlus /> },
            { value: "note", label: "Note", icon: <NotebookPen /> },
          ]}
        />
        {mode === "link" ? (
          <>
            <Field label="Link">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… YouTube, TikTok, Instagram or an article" inputMode="url" autoFocus />
            </Field>
            {source === "instagram" ? <p className="rounded-[10px] bg-accent-soft px-3 py-2 text-[13px] text-ink/80">{INSTAGRAM_HINT}</p> : null}
            {source === "youtube" || source === "tiktok" || source === "instagram" ? <p className="text-[12px] text-muted">{AUDIO_NOTE}</p> : null}
            {source === "instagram" || caption ? (
              <Field label="Caption (optional)">
                <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={3} placeholder="Paste the post's caption" />
              </Field>
            ) : null}
          </>
        ) : null}
        {mode === "screenshot" ? (
          <div className="flex flex-col gap-2">
            {preview ? (
              <div className="relative overflow-hidden rounded-[12px] border border-border">
                <img src={preview} alt="Screenshot to save" className="max-h-72 w-full object-contain" />
                <Button size="icon" variant="secondary" className="absolute right-2 top-2" onClick={() => setFile(null)} aria-label="Remove screenshot">
                  <X />
                </Button>
              </div>
            ) : (
              <button type="button" onClick={() => fileInput.current?.click()} className="grid h-36 place-items-center rounded-[12px] border border-dashed border-border bg-surface text-sm text-muted hover:border-ink/30">
                <span className="flex flex-col items-center gap-1">
                  <ImagePlus className="size-5" />
                  Drop, paste or choose a screenshot
                </span>
              </button>
            )}
            <input ref={fileInput} type="file" accept="image/*,.heic,.heif" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
            <p className="text-[12px] text-muted">Stored privately, resized, with location and camera details removed.</p>
          </div>
        ) : null}
        <Field label={mode === "note" ? "Note" : "My note (optional)"}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={mode === "note" ? 5 : 2} placeholder={mode === "note" ? "A place a friend recommended, a list from a forum…" : "Why I saved it"} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Trip">
            <NativeSelect
              value={tripId}
              onChange={(e) => {
                setTripId(e.target.value);
                setCityId("");
              }}
            >
              <option value="">No trip</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="City">
            <NativeSelect value={cityId} onChange={(e) => setCityId(e.target.value)}>
              <option value="">Any city</option>
              {tripCities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {tripId ? "" : ` · ${c.tripTitle}`}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Board">
            <NativeSelect value={boardId} onChange={(e) => setBoardId(e.target.value)}>
              <option value="">{tripId ? "The trip's board" : "Someday"}</option>
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        {!aiReady ? <p className="text-[12px] text-muted">AI extraction is off or not set up (Settings → AI), so you add places by hand after saving.</p> : null}
      </div>
    </ResponsiveDialog>
  );
}
