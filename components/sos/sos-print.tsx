"use client";
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { filledFields, type MedicalCard } from "@/lib/medical";
import { numberTiles, type SosCountry, type SosData, type SosInsurance, type SosStay, type SosTrip } from "@/lib/sos";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/misc";

const NUMBER_LABEL = { general: "Emergency", police: "Police", ambulance: "Ambulance", fire: "Fire" } as const;

/** Which of the private parts go on the printed card. Medical info and the policy number are off by default. */
export type PrintChoices = { policyNumber: boolean; medical: boolean };

/**
 * "Print SOS card": a wallet-size (A6) card to print or save as PDF. Emergency numbers, the embassy, hotel
 * addresses in the local script and English, the insurance hotline and my contacts at home. The policy
 * number and medical info only when ticked.
 */
export function SosPrint({ data, trip, country, stays, privateOpen }: { data: SosData; trip: SosTrip; country: SosCountry | null; stays: SosStay[]; privateOpen: { insurance: SosInsurance | null; medical: MedicalCard } | null }) {
  const [open, setOpen] = useState(false);
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const [choices, setChoices] = useState<PrintChoices>({ policyNumber: false, medical: false });
  const policy = privateOpen?.insurance ?? null;
  const medical = privateOpen && privateOpen.medical.enabled ? filledFields(privateOpen.medical) : [];
  const print = () => {
    setOpen(false);
    // Let the dialog close before the print preview takes its picture of the page.
    setTimeout(() => window.print(), 150);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium hover:bg-ink/5">
        <Printer className="size-4" /> Print SOS card
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Print SOS card</DialogTitle>
            <DialogDescription>Wallet size (A6). Choose “Save as PDF” in the print dialog to keep a file.</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-3">
            <label className="flex items-start gap-3">
              <Checkbox checked={choices.policyNumber} disabled={!policy?.policyNo} onCheckedChange={(v) => setChoices({ ...choices, policyNumber: v === true })} className="mt-0.5" />
              <span className="text-sm">
                <span className="font-medium">Include the insurance policy number</span>
                {!policy && <span className="block text-muted">Unlock insurance on this page to add its hotline and number.</span>}
              </span>
            </label>
            <label className="flex items-start gap-3">
              <Checkbox checked={choices.medical} disabled={!medical.length} onCheckedChange={(v) => setChoices({ ...choices, medical: v === true })} className="mt-0.5" />
              <span className="text-sm">
                <span className="font-medium">Include medical info</span>
                <span className="block text-muted">{medical.length ? "Anyone who finds the card can read it." : "Unlock the medical card on this page to add it."}</span>
              </span>
            </label>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={print}>
              <Printer /> Print / Save as PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {mounted && createPortal(<SosPrintCard data={data} trip={trip} country={country} stays={stays} policy={policy} medical={medical} choices={choices} />, document.body)}
    </>
  );
}

/** The printed card itself: hidden on screen, the only thing on the page when printing. */
export function SosPrintCard({ data, trip, country, stays, policy, medical, choices }: { data: SosData; trip: SosTrip; country: SosCountry | null; stays: SosStay[]; policy: SosInsurance | null; medical: { id: string; label: string; value: string }[]; choices: PrintChoices }) {
  const { tiles, fallback } = numberTiles(country?.numbers);
  const e = country?.embassy;
  const hotels = stays.filter((s, i) => stays.findIndex((x) => x.title === s.title && x.address === s.address) === i).slice(0, 4);
  return (
    <article data-testid="sos-print-card" className="sos-print-card hidden bg-white text-[9pt] leading-snug text-black print:block">
      <style>{"@media print { @page { size: A6; margin: 6mm; } }"}</style>
      <header className="flex items-baseline justify-between border-b-2 border-black pb-1">
        <h1 className="text-[14pt] font-bold">SOS · {country?.name ?? trip.title}</h1>
        <span className="text-[7pt]">{APP_NAME}</span>
      </header>
      <section className="mt-1.5">
        <h2 className="text-[7pt] font-semibold uppercase tracking-wider">Emergency numbers</h2>
        <p className="text-[11pt] font-bold">{tiles.map((t) => `${NUMBER_LABEL[t.key]} ${t.number}`).join(" · ")}</p>
        {fallback && <p className="text-[7pt]">International mobile emergency number. Check locally.</p>}
      </section>
      {e && (e.name || e.phone || e.emergencyPhone || e.address) && (
        <section className="mt-1.5">
          <h2 className="text-[7pt] font-semibold uppercase tracking-wider">Embassy</h2>
          {e.name && <p className="font-semibold">{e.name}</p>}
          {(e.phone || e.emergencyPhone) && <p>{[e.phone, e.emergencyPhone && `Emergency ${e.emergencyPhone}`].filter(Boolean).join(" · ")}</p>}
          {e.address && <p>{e.address}</p>}
        </section>
      )}
      {hotels.length > 0 && (
        <section className="mt-1.5">
          <h2 className="text-[7pt] font-semibold uppercase tracking-wider">Where I&apos;m staying</h2>
          <ul>
            {hotels.map((s) => (
              <li key={s.id} className="mt-0.5 break-inside-avoid">
                <p className="font-semibold">{s.title}</p>
                {s.localAddress && <p className="text-[10pt]">{s.localAddress}</p>}
                {s.address && <p>{s.address}</p>}
                {s.phone && <p>{s.phone}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {policy && (policy.hotline || (choices.policyNumber && policy.policyNo)) && (
        <section className="mt-1.5">
          <h2 className="text-[7pt] font-semibold uppercase tracking-wider">Insurance</h2>
          <p>
            {[policy.insurer, policy.hotline && `24/7 ${policy.hotline}`].filter(Boolean).join(" · ")}
            {choices.policyNumber && policy.policyNo ? ` · Policy ${policy.policyNo}` : ""}
          </p>
        </section>
      )}
      {data.contacts.length > 0 && (
        <section className="mt-1.5">
          <h2 className="text-[7pt] font-semibold uppercase tracking-wider">Emergency contacts</h2>
          <ul>
            {data.contacts.slice(0, 4).map((c) => (
              <li key={c.id}>
                {c.name}
                {c.relation ? ` (${c.relation})` : ""}: {c.phone}
              </li>
            ))}
          </ul>
        </section>
      )}
      {choices.medical && medical.length > 0 && (
        <section className="mt-1.5" data-testid="sos-print-medical">
          <h2 className="text-[7pt] font-semibold uppercase tracking-wider">Medical</h2>
          <ul>
            {medical.map((f) => (
              <li key={f.id}>
                <span className="font-semibold">{f.label}:</span> {f.value}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
