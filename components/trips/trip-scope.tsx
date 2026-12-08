"use client";
import { useCallback, useMemo, useState } from "react";
import { EmbeddedSection } from "@/components/common/embedded";
import { QuickAddDialogs } from "@/components/shell/quick-add-dialogs";
import { useWorkspace, WorkspaceProvider, type QuickAddKind, type QuickAddRequest } from "@/components/shell/workspace";
import type { CityOption, CountryOption } from "@/lib/types";

/**
 * Inside a trip's page the workspace is that trip, whatever is in focus elsewhere: its countries and
 * cities fill the pickers, and anything added lands in it.
 */
export function TripScope({ tripId, countries, cities, children }: { tripId: string; countries: CountryOption[]; cities: CityOption[]; children: React.ReactNode }) {
  const ws = useWorkspace();
  const [quick, setQuick] = useState<QuickAddRequest | null>(null);
  const openQuickAdd = useCallback((req: QuickAddRequest | QuickAddKind) => setQuick(typeof req === "string" ? { kind: req, tripId } : { tripId, ...req }), [tripId]);
  const value = useMemo(() => ({ ...ws, activeTripId: tripId, isAll: false, countries, cities, openQuickAdd }), [ws, tripId, countries, cities, openQuickAdd]);
  return (
    <WorkspaceProvider value={value}>
      <EmbeddedSection tripId={tripId}>{children}</EmbeddedSection>
      <QuickAddDialogs quick={quick} onClose={() => setQuick(null)} />
    </WorkspaceProvider>
  );
}
