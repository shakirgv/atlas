import { useTranslations } from "next-intl";
import Link from "next/link";
import { BarChart3, Library } from "lucide-react";
import { cn } from "@/lib/utils";

/** Overview | Collections: links, so each tab loads only its own data. */
export function StatsTabs({ active }: { active: "overview" | "collections" }) {
  const t = useTranslations();
  const tab = (key: "overview" | "collections", href: string, label: string, Icon: typeof Library) => (
    <Link
      href={href}
      aria-current={active === key ? "page" : undefined}
      className={cn(
        "relative -mb-px inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors [&_svg]:size-4",
        active === key ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink",
      )}
    >
      <Icon aria-hidden /> {label}
    </Link>
  );
  return (
    <nav aria-label={t("stats.tabs.label")} className="-mx-1 flex items-center gap-1 border-b border-border px-1">
      {tab("overview", "/stats", t("stats.tabs.overview"), BarChart3)}
      {tab("collections", "/stats?tab=collections", t("stats.tabs.collections"), Library)}
    </nav>
  );
}
