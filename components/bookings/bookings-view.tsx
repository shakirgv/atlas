"use client";
import { useMemo, useState, useTransition } from "react";
import { Plus, Ticket } from "lucide-react";
import { toast } from "sonner";
import { deleteBooking } from "@/actions/bookings";
import type { Booking } from "@/lib/types";
import { fmtDate, todayIso } from "@/lib/dates";
import { pluralize } from "@/lib/utils";
import { EmptyState } from "@/components/common/empty-state";
import { MigrationNotice } from "@/components/common/migration-notice";
import { PageHeader } from "@/components/common/page-header";
import { PageTransition, Stagger, StaggerItem } from "@/components/common/motion";
import { BookingCard } from "./booking-card";
import { BookingDialog } from "@/components/forms/booking-dialog";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { FilterChip } from "@/components/ui/misc";
import { useWorkspace } from "@/components/shell/workspace";

export function BookingsView({
  bookings,
  countries,
  cities,
  documents,
  missingTable,
}: {
  bookings: Booking[];
  countries: { id: string; name: string; flag: string }[];
  cities: { id: string; name: string }[];
  documents: { id: string; title: string }[];
  missingTable: boolean;
}) {
  const ws = useWorkspace();
  const confirm = useConfirm();
  const [dialog, setDialog] = useState<{ booking: Booking | null } | null>(null);
  const [filter, setFilter] = useState<"upcoming" | "past" | "all">("upcoming");
  const [, start] = useTransition();
  const today = todayIso();

  const filtered = useMemo(
    () =>
      bookings
        .filter((b) => {
          const d = (b.end_at ?? b.start_at ?? "").slice(0, 10);
          if (filter === "all" || !d) return true;
          return filter === "upcoming" ? d >= today : d < today;
        })
        .sort((a, b) => (a.start_at ?? "9999").localeCompare(b.start_at ?? "9999") * (filter === "past" ? -1 : 1)),
    [bookings, filter, today],
  );
  const groups = useMemo(() => {
    const m = new Map<string, Booking[]>();
    for (const b of filtered) {
      const k = b.start_at?.slice(0, 10) ?? "No date";
      m.set(k, [...(m.get(k) ?? []), b]);
    }
    return Array.from(m.entries());
  }, [filtered]);

  if (missingTable) {
    return (
      <PageTransition>
        <PageHeader eyebrow="Plan" title="Bookings" />
        <MigrationNotice />
      </PageTransition>
    );
  }

  return (
    <PageTransition className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Plan"
        title="Bookings"
        description={bookings.length ? `${pluralize(bookings.length, "booking")} · shown in the itinerary on their dates` : "Flights, trains and stays — with confirmation numbers at hand."}
        actions={
          <Button onClick={() => setDialog({ booking: null })}>
            <Plus /> Add booking
          </Button>
        }
      />
      {!bookings.length ? (
        <EmptyState icon={Ticket} title="No bookings yet" description="Add flights, trains and hotels. They appear on the right day in your itinerary, and can be added as expenses in one tap." action={<Button onClick={() => setDialog({ booking: null })}><Plus /> Add your first booking</Button>} />
      ) : (
        <>
          <div className="flex gap-2">
            {(["upcoming", "past", "all"] as const).map((f) => (
              <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>
                {f[0]!.toUpperCase() + f.slice(1)}
              </FilterChip>
            ))}
          </div>
          {!filtered.length ? (
            <EmptyState compact icon={Ticket} title={`No ${filter} bookings`} />
          ) : (
            <div className="flex flex-col gap-8">
              {groups.map(([day, list]) => (
                <section key={day} aria-label={day}>
                  <h2 className="mb-3 flex items-baseline gap-3 text-xl font-semibold">
                    {day === "No date" ? day : fmtDate(day, "EEEE, dd MMM yyyy")}
                    {day === today && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white">TODAY</span>}
                  </h2>
                  <Stagger className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
                    {list.map((b) => {
                      const country = countries.find((c) => c.id === b.trip_country_id);
                      const city = cities.find((c) => c.id === b.city_id);
                      const doc = documents.find((d) => d.id === b.document_id);
                      return (
                        <StaggerItem key={b.id}>
                          <BookingCard
                            booking={b}
                            country={country}
                            city={city}
                            doc={doc}
                            baseCurrency={ws.baseCurrency}
                            onEdit={() => setDialog({ booking: b })}
                            onDelete={async () => {
                              if (!(await confirm({ title: `Delete “${b.title}”?`, confirmLabel: "Delete booking" }))) return;
                              start(async () => {
                                const res = await deleteBooking(b.id);
                                if (!res.ok) toast.error(res.error);
                                else toast.success("Booking deleted");
                              });
                            }}
                          />
                        </StaggerItem>
                      );
                    })}
                  </Stagger>
                </section>
              ))}
            </div>
          )}
        </>
      )}
      {dialog && <BookingDialog open onOpenChange={(o) => !o && setDialog(null)} booking={dialog.booking} documents={documents} />}
    </PageTransition>
  );
}
