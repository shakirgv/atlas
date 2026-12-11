"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTheme } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConfirmProvider } from "@/components/ui/confirm";
import { MotionProvider } from "@/components/common/motion";
import { CommandPalette } from "./command-palette";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { WelcomeDialog } from "./welcome-dialog";
import { QuickAddDialogs } from "./quick-add-dialogs";
import { AiPanelProvider } from "@/components/ai/ai-panel";
import { SosLauncher } from "@/components/sos/sos-launcher";
import { useKeepScrollOnSave } from "@/hooks/use-keep-scroll-on-save";
import { WorkspaceProvider, type QuickAddKind, type QuickAddRequest, type Workspace } from "./workspace";
import { setPlanningPrefs, setUnitPrefs } from "@/lib/format";
import { readPrefs } from "@/lib/prefs";

export function AppShell({ workspace, sidebarCollapsed, children }: { workspace: Workspace; sidebarCollapsed: boolean; children: React.ReactNode }) {
  const t = useTranslations();
  const [collapsed, setCollapsed] = useState(sidebarCollapsed);
  const [quick, setQuick] = useState<QuickAddRequest | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { setTheme } = useTheme();
  useKeepScrollOnSave();
  // Before anything below renders: dates, times and units follow Settings → Units & formats, as on the server.
  const prefsRaw = (workspace.settings as { prefs?: unknown } | null)?.prefs;
  const prefs = useMemo(() => readPrefs(prefsRaw), [prefsRaw]);
  setUnitPrefs(prefs.units);
  setPlanningPrefs(prefs.planning);

  // First load on a new device: adopt the theme saved in Settings.
  useEffect(() => {
    const saved = workspace.settings?.theme;
    if (saved && !localStorage.getItem("atlas-theme")) setTheme(saved);
  }, [workspace.settings?.theme, setTheme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleSidebar = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      document.cookie = `sidebar=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);

  const openQuickAdd = useCallback(
    (req: QuickAddRequest | QuickAddKind) => {
      const r = typeof req === "string" ? { kind: req } : req;
      // Most things need a trip first; a document or a dish doesn't.
      if (r.kind !== "trip" && r.kind !== "document" && r.kind !== "dish" && !workspace.trips.length) return setQuick({ kind: "trip" });
      setQuick(r);
    },
    [workspace.trips.length],
  );

  const value = useMemo(
    () => ({ ...workspace, openQuickAdd, openPalette: () => setPaletteOpen(true) }),
    [workspace, openQuickAdd],
  );

  return (
    <WorkspaceProvider value={value}>
      <MotionProvider>
        <TooltipProvider delayDuration={300}>
          <ConfirmProvider>
            <AiPanelProvider>
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
              {t("nav.skipToContent")}
            </a>
            <div className="flex min-h-dvh">
              <Sidebar collapsed={collapsed} onToggle={toggleSidebar} />
              <div className="flex min-w-0 flex-1 flex-col">
                <Topbar />
                <main id="main" className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-32 pt-6 has-[[data-full-bleed]]:max-w-none md:px-8 md:pb-16 md:pt-8">
                  {children}
                </main>
              </div>
            </div>
            <MobileNav />
            <SosLauncher />
            <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
            <WelcomeDialog open={!workspace.settings?.display_name} />
            <QuickAddDialogs quick={quick} onClose={() => setQuick(null)} />
            </AiPanelProvider>
          </ConfirmProvider>
        </TooltipProvider>
      </MotionProvider>
    </WorkspaceProvider>
  );
}
