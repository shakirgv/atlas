"use client";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImagePlus, Images, Info, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { savePhotos } from "@/actions/photos";
import { IMAGE_ACCEPT, uploadPhotos } from "@/lib/upload";
import type { PhotoEntityType } from "@/lib/types";
import { requestCover, type CoverKind } from "@/hooks/use-auto-cover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useWorkspace } from "@/components/shell/workspace";
import { CoverPicker } from "./cover-picker";

/** Overlay controls for a hero cover: upload (always overrides), re-fetch, choose another. */
export function CoverActions({ kind, id, attribution }: { kind: CoverKind; id: string; attribution?: string | null }) {
  const t = useTranslations();
  const ws = useWorkspace();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [pickerOpen, setPickerOpen] = useState(false);

  const upload = (file: File) =>
    start(async () => {
      const metas = await uploadPhotos(ws.userId, kind as PhotoEntityType, id, [file]);
      if (!metas.length) return void toast.error(t("common.uploadFailed"));
      const res = await savePhotos(kind as PhotoEntityType, id, metas, { setCover: true });
      if (!res.ok) return void toast.error(res.error);
      toast.success(t("covers.updated"));
      router.refresh();
    });

  const refetch = () =>
    start(async () => {
      const found = await requestCover(kind, id, { onlyIfEmpty: false });
      if (found) {
        toast.success(t("covers.foundNew"));
        router.refresh();
      } else toast(t("covers.noPhotoFound"), { description: t("covers.keepingCurrent") });
    });

  return (
    <div className="flex items-center gap-1.5">
      {attribution ? (
        <Popover>
          <PopoverTrigger className="grid size-9 place-items-center rounded-full bg-black/40 text-white backdrop-blur-md hover:bg-black/55" aria-label={t("covers.credit")}>
            <Info className="size-4" />
          </PopoverTrigger>
          <PopoverContent className="text-xs leading-relaxed text-muted">{attribution}</PopoverContent>
        </Popover>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3 text-[13px] font-medium text-white backdrop-blur-md hover:bg-black/55" aria-label={t("covers.options")}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
          <span className="max-sm:sr-only">{t("covers.cover")}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => input.current?.click()}>
            <ImagePlus /> {t("covers.uploadPhoto")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={refetch}>
            <RefreshCw /> {t("covers.refetch")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPickerOpen(true)}>
            <Images /> {t("covers.chooseAnother")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />
      {pickerOpen && <CoverPicker open onOpenChange={setPickerOpen} kind={kind} id={id} />}
    </div>
  );
}
