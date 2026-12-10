"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore, ExternalLink, Loader2, Play, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { deleteInspiration, markInspirationReviewed, updateInspiration } from "@/actions/inspiration";
import { AUDIO_NOTE, embedUrl } from "@/lib/inspiration/model";
import type { BoardView, CityOption, InspirationItemView, PlaceOption, SuggestionView, TripOption } from "@/lib/inspiration/view";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { InlineConfirmButton } from "@/components/ui/confirm";
import { runExtractionToast } from "./add-inspiration-dialog";
import { itemTitle, sourceName } from "@/lib/inspiration/view";
import { SourceIcon } from "./inspiration-card";
import { SuggestionList } from "./suggestion-list";

/** The video player, only after a click: until then no YouTube or TikTok script or cookie reaches the page. */
function Embed({ item }: { item: InspirationItemView }) {
  const [on, setOn] = useState(false);
  const src = embedUrl(item.source, item.meta);
  if (!src) return null;
  if (!on) {
    return (
      <button type="button" onClick={() => setOn(true)} className="relative block w-full overflow-hidden rounded-[12px] bg-ink/90 text-white">
        {item.thumbUrl ? (
          <img src={item.thumbUrl} alt="" className="aspect-video w-full object-cover opacity-70" />
        ) : (
          <div className="aspect-video w-full" />
        )}
        <span className="absolute inset-0 grid place-items-center">
          <span className="flex items-center gap-2 rounded-full bg-black/60 px-4 py-2 text-sm font-medium">
            <Play className="size-4" />
            Play here · loads {item.source === "youtube" ? "YouTube" : "TikTok"}
          </span>
        </span>
      </button>
    );
  }
  return (
    <iframe
      src={src}
      title={itemTitle(item)}
      className={item.source === "tiktok" ? "mx-auto aspect-[9/16] w-full max-w-[340px] rounded-[12px]" : "aspect-video w-full rounded-[12px]"}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      referrerPolicy="strict-origin-when-cross-origin"
      sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
    />
  );
}

export function InspirationDetail({
  item,
  suggestions,
  boards,
  trips,
  cities,
  places,
  aiReady,
  onClose,
}: {
  item: InspirationItemView | null;
  suggestions: SuggestionView[];
  boards: BoardView[];
  trips: TripOption[];
  cities: CityOption[];
  places: PlaceOption[];
  aiReady: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [caption, setCaption] = useState("");
  const [tags, setTags] = useState("");
  const [expanded, setExpanded] = useState(false);
  const id = item?.id ?? null;

  useEffect(() => {
    if (!item) return;
    const t = setTimeout(() => {
      setNote(item.note ?? "");
      setCaption("");
      setTags(item.tags.join(", "));
      setExpanded(false);
    }, 0);
    // Opening a new item marks it Reviewed.
    if (item.status === "new") void markInspirationReviewed(item.id);
    return () => clearTimeout(t);
    // Only when another item opens, not on every refresh of the same one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!item) return <ResponsiveDialog open={false} onOpenChange={onClose} title="Inspiration">{null}</ResponsiveDialog>;

  const save = (patch: Parameters<typeof updateInspiration>[1], done?: string) =>
    start(async () => {
      const res = await updateInspiration(item.id, patch);
      if (!res.ok) return void toast.error(res.error);
      if (done) toast.success(done);
      router.refresh();
    });
  const tripCities = cities.filter((c) => !item.tripId || c.tripId === item.tripId);
  const long = (item.caption?.length ?? 0) > 600;

  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title={itemTitle(item)} className="sm:max-w-3xl" bodyClassName="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
        <SourceIcon item={item} className="size-4" />
        <span>{sourceName(item)}</span>
        {item.author ? <span>· {item.author}</span> : null}
        {item.url ? (
          <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-accent hover:underline">
            Open original <ExternalLink className="size-3.5" />
          </a>
        ) : null}
      </div>

      <Embed item={item} />
      {item.type === "screenshot" && item.imageUrl ? (
        <img src={item.imageUrl} alt="Saved screenshot" className="max-h-[70vh] w-full rounded-[12px] object-contain" />
      ) : null}
      {!embedUrl(item.source, item.meta) && item.type === "link" && item.thumbUrl ? (
        <img src={item.thumbUrl} alt="" className="max-h-72 w-full rounded-[12px] object-cover" />
      ) : null}
      {item.source === "youtube" || item.source === "tiktok" || item.source === "instagram" ? <p className="-mt-3 text-[12px] text-muted">{AUDIO_NOTE}</p> : null}

      {item.caption ? (
        <section className="flex flex-col gap-1">
          <h3 className="text-[13px] font-medium text-muted">{item.source === "article" ? "Article excerpt" : item.type === "link" ? "Caption and description" : "Text"}</h3>
          <p className={expanded || !long ? "whitespace-pre-line text-[14px] leading-relaxed" : "line-clamp-[8] whitespace-pre-line text-[14px] leading-relaxed"}>{item.caption}</p>
          {long ? (
            <button type="button" className="self-start text-[13px] font-medium text-accent hover:underline" onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Show less" : "Read more"}
            </button>
          ) : null}
        </section>
      ) : item.type === "link" ? (
        <section className="flex flex-col gap-2 rounded-[12px] bg-accent-soft p-3">
          <p className="text-[13px]">{item.meta.hint ?? "No caption could be read from this link."}</p>
          <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={3} placeholder="Paste the caption here" aria-label="Caption" />
          <div className="flex justify-end">
            <Button
              size="sm"
              disabled={pending || !caption.trim()}
              onClick={() =>
                start(async () => {
                  const res = await updateInspiration(item.id, { caption });
                  if (!res.ok) return void toast.error(res.error);
                  router.refresh();
                  if (aiReady) await runExtractionToast(item.id, router);
                })
              }
            >
              Save caption{aiReady ? " and find places" : ""}
            </Button>
          </div>
        </section>
      ) : null}

      {item.extractionNote ? <p className="rounded-[10px] bg-ink/5 px-3 py-2 text-[13px] text-ink/80">{item.extractionNote}</p> : null}
      <SuggestionList itemId={item.id} list={suggestions} cities={cities} places={places} sourceTitle={item.title} itemCityId={item.cityId} />
      {aiReady ? (
        <Button variant="ghost" size="sm" className="self-start" disabled={pending} onClick={() => start(async () => void (await runExtractionToast(item.id, router)))}>
          {pending ? <Loader2 className="animate-spin" /> : item.extraction ? <RefreshCw /> : <Sparkles />}
          {item.extraction ? "Find places again" : "Find places with AI"}
        </Button>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2">
        <Field label="My note" className="sm:col-span-2">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (item.note ?? "") && save({ note })} rows={3} placeholder="Why I saved it" />
        </Field>
        <Field label="Tags" hint="Separate with commas">
          <Input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            onBlur={() => {
              const next = [...new Set(tags.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean))].slice(0, 20);
              if (next.join(",") !== item.tags.join(",")) save({ tags: next });
            }}
            placeholder="food, rooftop"
          />
        </Field>
        <Field label="Board">
          <NativeSelect value={item.boardId ?? ""} onChange={(e) => save({ boardId: e.target.value || null }, "Moved")}>
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Trip">
          <NativeSelect value={item.tripId ?? ""} onChange={(e) => save({ tripId: e.target.value || null, cityId: null })}>
            <option value="">No trip</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="City">
          <NativeSelect value={item.cityId ?? ""} onChange={(e) => save({ cityId: e.target.value || null })}>
            <option value="">Any city</option>
            {tripCities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {item.tripId ? "" : ` · ${c.tripTitle}`}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </section>

      <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => save({ status: item.status === "archived" ? "reviewed" : "archived" }, item.status === "archived" ? "Back on the board" : "Archived")}>
          {item.status === "archived" ? <ArchiveRestore /> : <Archive />}
          {item.status === "archived" ? "Unarchive" : "Archive"}
        </Button>
        <InlineConfirmButton
          disabled={pending}
          icon={<Trash2 />}
          confirmLabel="Click again to delete (added places stay)"
          onConfirm={() =>
            start(async () => {
              const res = await deleteInspiration(item.id);
              if (!res.ok) return void toast.error(res.error);
              onClose();
              router.refresh();
            })
          }
        />
      </div>
    </ResponsiveDialog>
  );
}
