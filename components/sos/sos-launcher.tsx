"use client";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Siren } from "lucide-react";
import { useWorkspace } from "@/components/shell/workspace";
import { useNow } from "@/hooks/use-now";
import { sosActive } from "@/lib/sos";
import { deviceToday, warmSos } from "@/lib/sos-client";

/**
 * The floating red SOS button, shown on every page while a real trip runs (and from the day before it
 * starts). Alt+Shift+S opens the page too. Opening the app online also refreshes the SOS page's offline copy.
 */
export function SosLauncher() {
  const tx = useTranslations();
  const ws = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const now = useNow();

  useEffect(() => {
    const t = setTimeout(() => void warmSos(), 4000);
    const onOnline = () => void warmSos();
    window.addEventListener("online", onOnline);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.code === "KeyS") {
        e.preventDefault();
        router.push("/sos");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const real = ws.trips.filter((t) => !t.is_sample && t.status !== "dreaming").map((t) => ({ start: t.start_date, end: t.end_date }));
  if (!now || !sosActive(real, deviceToday(now)) || pathname === "/sos") return null;
  return (
    <Link
      href="/sos"
      prefetch={false}
      className="no-print fixed bottom-24 right-4 z-40 inline-flex h-14 items-center gap-2 rounded-full bg-danger px-5 text-base font-semibold text-white shadow-[0_8px_24px_rgb(214_69_69/0.45)] transition-transform hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger md:bottom-6 md:right-6"
      aria-label={tx("sos.launcher")}
    >
      <Siren className="size-5" aria-hidden /> {tx("sos.title")}
    </Link>
  );
}
