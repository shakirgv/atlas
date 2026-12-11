"use client";
import { TripDialog } from "@/components/forms/trip-dialog";
import { AddCountriesDialog } from "@/components/forms/add-countries-dialog";
import { AddCitiesDialog } from "@/components/forms/add-cities-dialog";
import { PlaceDialog } from "@/components/forms/place-dialog";
import { ExpenseSheet } from "@/components/forms/expense-sheet";
import { MemoryDialog } from "@/components/forms/memory-composer";
import { DocumentDialog } from "@/components/forms/document-dialog";
import { BookingDialog } from "@/components/forms/booking-dialog";
import { QuickAddEvent } from "@/components/events/quick-add-event";
import { TriedSheet } from "@/components/food/tried-sheet";
import type { QuickAddRequest } from "./workspace";

/** The "add" dialog that was asked for. It reads the workspace around it, so it adds to that trip. */
export function QuickAddDialogs({ quick, onClose }: { quick: QuickAddRequest | null; onClose: () => void }) {
  const close = (open: boolean) => !open && onClose();
  return (
    <>
      {quick?.kind === "trip" && <TripDialog open onOpenChange={close} draft={quick.draft as Parameters<typeof TripDialog>[0]["draft"]} />}
      {quick?.kind === "country" && <AddCountriesDialog open onOpenChange={close} tripId={quick.tripId} />}
      {quick?.kind === "city" && <AddCitiesDialog open onOpenChange={close} tripCountryId={quick.tripCountryId} />}
      {quick?.kind === "place" && <PlaceDialog open onOpenChange={close} cityId={quick.cityId} tripCountryId={quick.tripCountryId} />}
      {quick?.kind === "expense" && <ExpenseSheet open onOpenChange={close} tripCountryId={quick.tripCountryId} preset={quick.preset} />}
      {quick?.kind === "memory" && <MemoryDialog open onOpenChange={close} preset={{ tripCountryId: quick.tripCountryId, cityId: quick.cityId, ...(quick.draft as Parameters<typeof MemoryDialog>[0]["preset"]) }} />}
      {quick?.kind === "document" && <DocumentDialog open onOpenChange={close} preset={{ tripId: quick.tripId, tripCountryId: quick.tripCountryId, ...(quick.draft as Parameters<typeof DocumentDialog>[0]["preset"]) }} />}
      {quick?.kind === "event" && <QuickAddEvent onClose={onClose} cityId={quick.cityId} />}
      {quick?.kind === "dish" && <TriedSheet dish={null} preset={{ cityId: quick.cityId ?? null }} onClose={onClose} />}
      {quick?.kind === "booking" && <BookingDialog open onOpenChange={close} draft={quick.draft as Parameters<typeof BookingDialog>[0]["draft"]} />}
    </>
  );
}
