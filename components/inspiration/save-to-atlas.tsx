"use client";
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
          Save from anywhere
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(92vw,380px)] text-[13px]" align="end">
        <div className="flex flex-col gap-3">
          <section className="flex flex-col gap-1.5">
            <h3 className="font-semibold">On a computer: the “Save to Atlas” bookmark</h3>
            <p className="text-muted">Drag this button to your bookmarks bar. On any page, click the bookmark to save that page here.</p>
            {code ? (
              // A bookmarklet only works as a real link to drag; React would block a javascript: href, so it is set by hand.
              <a
                ref={(el) => {
                  if (el) el.setAttribute("href", code);
                }}
                onClick={(e) => {
                  e.preventDefault();
                  toast.message("Drag it to the bookmarks bar instead of clicking.");
                }}
                className="inline-flex w-fit cursor-grab items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 font-medium text-white"
                draggable
              >
                <Bookmark className="size-3.5" />
                Save to Atlas
              </a>
            ) : null}
            <p className="text-muted">No bookmarks bar? Make a new bookmark and paste this as its address:</p>
            <div className="flex gap-1.5">
              <code className="min-w-0 flex-1 truncate rounded-[8px] bg-ink/5 px-2 py-1.5 font-mono text-[11px]">{code}</code>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Copy bookmarklet"
                onClick={async () => {
                  await navigator.clipboard.writeText(code).catch(() => {});
                  toast.success("Copied");
                }}
              >
                <Copy />
              </Button>
            </div>
          </section>
          <section className="flex flex-col gap-1.5 border-t border-border pt-3">
            <h3 className="flex items-center gap-1.5 font-semibold">
              <Share2 className="size-3.5" />
              On Android: share to Atlas
            </h3>
            <p className="text-muted">Install Atlas (browser menu → Install app or Add to Home screen). Then Share in TikTok, Instagram, YouTube or Chrome lists Atlas, and opens this page with the link filled in.</p>
            <p className="text-muted">iPhone and iPad don&apos;t let web apps appear in the share sheet: copy the link and paste it here (Ctrl/⌘+V on this page opens “Add inspiration”).</p>
          </section>
        </div>
      </PopoverContent>
    </Popover>
  );
}
