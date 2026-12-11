"use client";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { GROUP_META, groupOfSection, searchSettings, SETTINGS_GROUPS, settingsHref, type SettingsEntry, type SettingsGroup } from "@/lib/settings-registry";
import { cn } from "@/lib/utils";
import { NativeSelect } from "@/components/ui/input";

const currentGroup = (pathname: string): SettingsGroup => (SETTINGS_GROUPS.find((g) => pathname.startsWith(`/settings/${g}`)) ?? "account");

/** Briefly marks the row a search or link jumped to. */
function flash(anchor: string) {
  const el = document.getElementById(anchor);
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  el.classList.add("settings-flash");
  setTimeout(() => el.classList.remove("settings-flash"), 1600);
  const focusable = el.querySelector<HTMLElement>("input, select, button, [role=switch], textarea");
  focusable?.focus({ preventScroll: true });
  return true;
}

/** The section in view, for the nav highlight. */
function useActiveSection(group: SettingsGroup) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>("[data-settings-section]")];
    if (!sections.length) return;
    const visible = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.settingsSection!;
          if (e.isIntersecting) visible.set(id, e.boundingClientRect.top);
          else visible.delete(id);
        }
        const order = sections.map((s) => s.dataset.settingsSection!);
        const first = order.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "-80px 0px -55% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [group]);
  return active;
}

export function SettingsSearch() {
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const results = useMemo(() => searchSettings(query).slice(0, 8), [query]);
  const go = (s: SettingsEntry) => {
    setOpen(false);
    setQuery("");
    if (pathname.startsWith(`/settings/${s.group}`)) {
      history.replaceState(null, "", `#${s.anchor}`);
      flash(s.anchor);
    } else router.push(settingsHref(s));
  };
  return (
    <div className="relative w-full max-w-[720px]">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setIndex((i) => Math.min(i + 1, results.length - 1));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setIndex((i) => Math.max(i - 1, 0));
          }
          if (e.key === "Enter" && results[index]) {
            e.preventDefault();
            go(results[index]);
          }
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder={t("settings.nav.searchPlaceholder")}
        aria-label={t("settings.nav.search")}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="settings-search-results"
        aria-activedescendant={results[index] ? `settings-result-${index}` : undefined}
        className="h-10 w-full rounded-[10px] border border-border bg-surface ps-9 pe-3 text-sm outline-none focus-visible:border-accent focus-visible:ring-4 focus-visible:ring-ring/30 max-md:h-11 max-md:text-base"
      />
      {open && query.trim() ? (
        <ul id="settings-search-results" role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto scrollbar-soft rounded-xl border border-border bg-surface p-1 shadow-lg">
          {results.length ? (
            results.map((s, i) => (
              <li key={`${s.group}-${s.anchor}`} id={`settings-result-${i}`} role="option" aria-selected={i === index}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => go(s)} className={cn("flex w-full items-baseline justify-between gap-3 rounded-lg px-2.5 py-2 text-start text-sm hover:bg-ink/5", i === index && "bg-ink/5")}>
                  <span>{s.label}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {GROUP_META[s.group].title} · {GROUP_META[s.group].sections.find((x) => x.id === s.section)?.title}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-2.5 py-2 text-sm text-muted">{t("settings.settingsNav.noSettingsMatch", { query })}</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}

/** Desktop: a sticky list of groups with their sections. Mobile: one select. */
export function SettingsNav() {
  const tx = useTranslations();
  const pathname = usePathname();
  const router = useRouter();
  const group = currentGroup(pathname);
  const active = useActiveSection(group);
  const handled = useRef(false);

  // Old links (/settings#security) land on Account: send them on to the group that has that section.
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const hash = decodeURIComponent(location.hash.slice(1));
    if (!hash) return;
    const owner = groupOfSection(hash);
    if (owner && owner !== group) return void router.replace(`/settings/${owner}#${hash}`);
    const t = setTimeout(() => flash(hash), 300);
    return () => clearTimeout(t);
  }, [group, router]);

  return (
    <>
      <div className="md:hidden">
        <label htmlFor="settings-jump" className="sr-only">
          {tx("settings.nav.section")}
        </label>
        <NativeSelect
          id="settings-jump"
          value={`${group}#${active ?? GROUP_META[group].sections[0].id}`}
          onChange={(e) => {
            const [g, s] = e.target.value.split("#") as [SettingsGroup, string];
            if (g === group) {
              history.replaceState(null, "", `#${s}`);
              flash(s);
            } else router.push(`/settings/${g}#${s}`);
          }}
          aria-label={tx("settings.nav.section")}
        >
          {SETTINGS_GROUPS.map((g) => (
            <optgroup key={g} label={GROUP_META[g].title}>
              {GROUP_META[g].sections.map((s) => (
                <option key={s.id} value={`${g}#${s.id}`}>
                  {s.title}
                </option>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
      </div>
      <nav aria-label={tx("settings.nav.label")} className="sticky top-6 hidden max-h-[calc(100vh-3rem)] overflow-y-auto scrollbar-soft md:block">
        <ul className="flex flex-col gap-4">
          {SETTINGS_GROUPS.map((g) => (
            <li key={g}>
              <Link href={`/settings/${g}`} aria-current={g === group ? "page" : undefined} className={cn("block rounded-lg px-2 py-1 text-sm font-semibold", g === group ? "text-ink" : "text-muted hover:text-ink")}>
                {GROUP_META[g].title}
              </Link>
              <ul className="mt-1 flex flex-col border-s border-border ps-2">
                {GROUP_META[g].sections.map((s) => {
                  const on = g === group && active === s.id;
                  return (
                    <li key={s.id}>
                      <Link
                        href={`/settings/${g}#${s.id}`}
                        onClick={(e) => {
                          if (g !== group) return;
                          e.preventDefault();
                          history.replaceState(null, "", `#${s.id}`);
                          flash(s.id);
                        }}
                        aria-current={on ? "location" : undefined}
                        className={cn("-ms-[9px] block border-s-2 py-1 ps-3 text-[13px] transition-colors", on ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink")}
                      >
                        {s.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
