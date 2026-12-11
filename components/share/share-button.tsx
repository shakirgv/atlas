"use client";
import { tr } from "@/lib/i18n";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Share2 } from "lucide-react";
import { useWorkspace } from "@/components/shell/workspace";
import { shareFacts, type RecapStory } from "@/lib/recap";
import { Tooltip } from "@/components/ui/tooltip";
import { ShareDialog } from "./share-dialog";

/** What a public recap link will show, line by line, before it is made. */
function includedLines(story: RecapStory) {
  const f = shareFacts(story, false);
  const memory = story.slides.find((s) => s.key === "memory");
  return [
    f.planned ? tr("recap.includedNumbersPlanned") : tr("recap.includedNumbers"),
    story.slides.some((s) => s.key === "map") ? tr("recap.includedRoute") : null,
    memory ? tr("recap.includedQuote") : null,
    story.photos.length ? tr("recap.includedPhotos", { count: Math.min(12, story.photos.length) }) : null,
  ].filter((x): x is string => Boolean(x));
}

/** The recap's share button, styled for its dark top bar. */
export function RecapShareButton({ story, moneyAllowed }: { story: RecapStory; moneyAllowed: boolean }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const [open, setOpen] = useState(false);
  const hasMoney = moneyAllowed && story.slides.some((s) => s.key === "money");
  return (
    <>
      <Tooltip content={t("recap.shareLink")} side="bottom">
        <button type="button" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-full hover:bg-white/10" aria-label={t("share.shareRecap")}>
          <Share2 className="size-5" />
        </button>
      </Tooltip>
      {open && (
        <ShareDialog
          kind="recap"
          year={story.year}
          title={t("share.recapNamed", { year: story.year })}
          enabled={ws.sharingEnabled}
          recapPhotos={story.photos.slice(0, 12).map((p) => ({ id: p.id, thumb: p.thumbUrl ?? p.url }))}
          recap={{ included: includedLines(story), moneyAllowed: hasMoney }}
          onOpenChange={setOpen}
        />
      )}
    </>
  );
}
