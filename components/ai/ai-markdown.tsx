"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Building2, CalendarDays, ExternalLink, Flag, MapPin, Plane, Ticket, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

const CHIP_ICONS: [RegExp, typeof MapPin][] = [
  [/^\/itinerary/, CalendarDays],
  [/^\/places/, MapPin],
  [/^\/cities/, Building2],
  [/^\/countries/, Flag],
  [/^\/trips/, Plane],
  [/^\/bookings/, Ticket],
  [/^\/budget/, Wallet],
];

/**
 * The assistant's Markdown: lists, bold, tables. Links to Atlas pages become chips that open the item;
 * outside links open in a new tab. No raw HTML.
 */
export function AiMarkdown({ children, className }: { children: string; className?: string }) {
  return (
    <div
      className={cn(
        "text-[14.5px] leading-relaxed text-ink/90 [&_h1]:mt-3 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:my-1.5 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:ps-5 [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1",
        className,
      )}
    >
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: label }) => {
            if (href?.startsWith("/") && !href.startsWith("//")) {
              const Icon = CHIP_ICONS.find(([re]) => re.test(href))?.[1] ?? MapPin;
              return (
                <Link href={href} className="mx-0.5 inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 align-baseline text-[13px] font-medium text-ink no-underline hover:border-accent">
                  <Icon className="size-3 text-accent" />
                  {label}
                </Link>
              );
            }
            const safe = href && /^https?:\/\//i.test(href) ? href : undefined;
            return (
              <a href={safe} target="_blank" rel="noopener noreferrer nofollow" className="text-accent">
                {label}
              </a>
            );
          },
          table: ({ children: c }) => (
            <div className="my-2 overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-start text-[13px]">{c}</table>
            </div>
          ),
          th: ({ children: c }) => <th className="border-b border-border bg-surface-2 px-2.5 py-1.5 font-semibold">{c}</th>,
          td: ({ children: c }) => <td className="border-b border-border/60 px-2.5 py-1.5 align-top">{c}</td>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

export function SourceLinks({ sources }: { sources: { url: string; title: string }[] }) {
  const t = useTranslations();
  const unique = [...new Map(sources.map((s) => [s.url, s])).values()].slice(0, 8);
  if (!unique.length) return null;
  return (
    <div className="mt-2 flex flex-col gap-1 border-t border-border pt-2">
      <p className="text-xs font-medium text-muted">{t("assistant.sources")}</p>
      {unique.map((s) => (
        <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1.5 truncate text-xs text-accent">
          <ExternalLink className="size-3 shrink-0" /> <span className="truncate">{s.title}</span>
        </a>
      ))}
    </div>
  );
}
