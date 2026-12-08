"use client";
import { createContext, useContext } from "react";

const Embedded = createContext<{ tripId: string } | null>(null);

/** Marks a section shown inside a trip's tab rather than as its own page. */
export function EmbeddedSection({ tripId, children }: { tripId: string; children: React.ReactNode }) {
  return <Embedded.Provider value={{ tripId }}>{children}</Embedded.Provider>;
}

export const useEmbedded = () => useContext(Embedded);

/** The address key for a section's own tabs: "tab" already names the trip's tab. */
export const useSectionParam = () => (useContext(Embedded) ? "view" : "tab");
