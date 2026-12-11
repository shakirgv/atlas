"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Bookmark, Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** The bookmarklet: opens Atlas's "Add inspiration" with the current page's link and title. Nothing is read from the page itself. */
export function bookmarklet(origin: string) {
  return `javascript:(()=>{window.open('${origin}/inspiration?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank','noopener')})()`;
}

/** "Save to Atlas": install instructions for the desktop bookmarklet and the Android share sheet. */
export function SaveToAtlas() {
  const tx = useTranslations();
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setOrigin(window.location.origin), 0);
    return () => clearTimeout(t);
  }, []);
  const code = origin ? bookmarklet(origin) : "";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary">
          <Bookmark />
          {tx("inspiration.saveAnywhere")}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(92vw,380px)] text-[13px]" align="end">
        <div className="flex flex-col gap-3">
          <section className="flex flex-col gap-1.5">
            <h3 className="font-semibold">{tx("inspiration.bookmarkTitle")}</h3>
            <p className="text-muted">{tx("inspiration.bookmarkHow")}</p>
            {code ? (
              // A bookmarklet only works as a real link to drag; React would block a javascript: href, so it is set by hand.
              <a
                ref={(el) => {
                  if (el) el.setAttribute("href", code);
                }}
                onClick={(e) => {
                  e.preventDefault();
                  toast.message(tx("inspiration.bookmarkDrag"));
                }}
                className="inline-flex w-fit cursor-grab items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 font-medium text-white"
                draggable
              >
                <Bookmark className="size-3.5" />
                {tx("inspiration.saveToAtlas")}
              </a>
            ) : null}
            <p className="text-muted">{tx("inspiration.noBookmarksBar")}</p>
            <div className="flex gap-1.5">
              <code className="min-w-0 flex-1 truncate rounded-[8px] bg-ink/5 px-2 py-1.5 font-mono text-[11px]">{code}</code>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={tx("inspiration.copyBookmarklet")}
                onClick={async () => {
                  await navigator.clipboard.writeText(code).catch(() => {});
                  toast.success(tx("inspiration.copied"));
                }}
              >
                <Copy />
              </Button>
            </div>
          </section>
          <section className="flex flex-col gap-1.5 border-t border-border pt-3">
            <h3 className="flex items-center gap-1.5 font-semibold">
              <Share2 className="size-3.5" />
              {tx("inspiration.saveToAtlasTexts.androidShareAtlas")}
            </h3>
            <p className="text-muted">{tx("inspiration.androidHow")}</p>
            <p className="text-muted">iPhone and iPad don&apos;t let web apps appear in the share sheet: copy the link and paste it here (Ctrl/⌘+V on this page opens “Add inspiration”).</p>
          </section>
        </div>
      </PopoverContent>
    </Popover>
  );
}
