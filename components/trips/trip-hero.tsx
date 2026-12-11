"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { usePageTitle } from "@/hooks/use-page-title";
import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { BookOpen, CalendarPlus, Crosshair, FileDown, Link2, MoreHorizontal, Pencil, Share2 } from "lucide-react";
import Link from "next/link";
import { setActiveTrip } from "@/actions/workspace";
import { Cover } from "@/components/common/cover";
import { HeroButton } from "@/components/common/hero";
import { SampleChip, TripStatusChip } from "@/components/common/status-chip";
import { CoverActions } from "@/components/cover/cover-actions";
import { TripDialog } from "@/components/forms/trip-dialog";
import { useWorkspace } from "@/components/shell/workspace";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { daysBetween, fmtRange } from "@/lib/dates";
import type { PrepSummary } from "@/lib/trip-view";
import type { Trip, TripStatus } from "@/lib/types";

import { PrepBar } from "./prep-bar";
import { TripMenu } from "./trip-menu";

const ShareDialog = dynamic(() => import("@/components/share/share-dialog").then((m) => m.ShareDialog), { ssr: false });
const PublicLinkDialog = dynamic(() => import("./public-link-dialog").then((m) => m.PublicLinkDialog), { ssr: false });
const ExportDialog = dynamic(() => import("./export-dialog").then((m) => m.ExportDialog), { ssr: false });

export function TripHero({
  trip,
  coverUrl,
  attribution,
  prep,
  caption,
  map,
  isActive,
}: {
  trip: Trip;
  coverUrl: string | null;
  attribution: string | null;
  prep: PrepSummary | null;
  /** "64 days to go", "Day 3 of 14", or "250 countries · 6 years" for a long trip. */
  caption: string | null;
  map: React.ReactNode;
  isActive: boolean;
}) {
  const t = useTranslations();
  usePageTitle(trip.title);
  const ws = useWorkspace();
  const router = useRouter();
  const [dialog, setDialog] = useState<"edit" | "link" | "story" | "export" | null>(null);
  const [, start] = useTransition();
  const days = daysBetween(trip.start_date, trip.end_date);
  const close = (open: boolean) => !open && setDialog(null);

  return (
    <>
      <Cover src={coverUrl} alt={trip.title} seed={trip.id} eager className="rounded-[20px] shadow-card">
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(0_0_0/0.3)_0%,rgb(0_0_0/0.05)_30%,rgb(0_0_0/0.35)_60%,rgb(0_0_0/0.8)_100%)]" />
        <div className="relative flex min-h-[300px] flex-col justify-between gap-6 p-4 sm:min-h-[340px] sm:p-6 md:min-h-[380px]">
          <div className="flex items-start justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <TripStatusChip status={trip.status as TripStatus} onPhoto />
              {trip.is_sample ? <SampleChip onPhoto /> : null}
            </span>
            <div className="flex items-center gap-1.5">
              <CoverActions kind="trip" id={trip.id} attribution={attribution} />
              <TripMenu
                trip={{ id: trip.id, title: trip.title, dream: trip.status === "dreaming", archived: Boolean(trip.archived_at) }}
                onDeleted={() => router.push("/trips")}
                trigger={
                  <HeroButton aria-label={t("trips.hero.actions")} className="w-9 justify-center px-0">
                    <MoreHorizontal />
                  </HeroButton>
                }
              >
                <DropdownMenuItem onSelect={() => setDialog("edit")}>
                  <Pencil /> {t("trips.hero.edit")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog("link")}>
                  <Link2 /> {t("trips.hero.shareLink")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog("export")}>
                  <FileDown /> {t("trips.hero.exportPdf")}
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={`/trips/${trip.id}/journal`}>
                    <BookOpen /> {t("memories.menu.exportJournal")}
                  </Link>
                </DropdownMenuItem>
                {/* A plain link: the answer is a file to download, not a page. */}
                <DropdownMenuItem asChild>
                  <a href={`/api/trips/${trip.id}/calendar`} download>
                    <CalendarPlus /> {t("trips.hero.addToCalendar")}
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog("story")}>
                  <Share2 /> {t("trips.hero.shareStory")}
                </DropdownMenuItem>
                {!isActive && (
                  <DropdownMenuItem onSelect={() => start(async () => void (await setActiveTrip(trip.id)))}>
                    <Crosshair /> {t("trips.hero.focus")}
                  </DropdownMenuItem>
                )}
              </TripMenu>
            </div>
          </div>

          <div className="flex flex-col gap-4 text-white md:flex-row md:items-end md:justify-between md:gap-6">
            <div className="min-w-0">
              <p className="num text-sm font-medium text-white/80">
                {fmtRange(trip.start_date, trip.end_date)}
                {days ? ` · ${tr("units.days", { count: days })}` : ""}
              </p>
              <h1 className="mt-1 text-[32px] font-semibold leading-[1.05] [overflow-wrap:anywhere] sm:text-[48px]">{trip.title}</h1>
              {trip.description ? <p className="mt-2 line-clamp-2 max-w-2xl text-[15px] text-white/85">{trip.description}</p> : null}
              {prep ? <PrepBar prep={prep} onPhoto className="mt-4 w-full max-w-sm" /> : null}
            </div>
            {map || caption ? (
              <figure className="w-full max-w-64 shrink-0 md:max-w-72">
                {map ? <div className="overflow-hidden rounded-xl shadow-lg ring-1 ring-white/25">{map}</div> : null}
                {caption ? <figcaption className="num mt-2 text-sm font-semibold md:text-right">{caption}</figcaption> : null}
              </figure>
            ) : null}
          </div>
        </div>
      </Cover>
      {dialog === "edit" && <TripDialog open onOpenChange={close} trip={trip} />}
      {dialog === "story" && <ShareDialog kind="trip" targetId={trip.id} title={trip.title} enabled={ws.sharingEnabled} onOpenChange={close} />}
      {dialog === "link" && <PublicLinkDialog tripId={trip.id} title={trip.title} enabled={ws.sharingEnabled} onOpenChange={close} />}
      {dialog === "export" && <ExportDialog tripId={trip.id} onOpenChange={close} />}
    </>
  );
}
