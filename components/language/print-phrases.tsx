"use client";
import { useTranslations } from "next-intl";
import { tr } from "@/lib/i18n";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { PHRASE_CATEGORIES } from "@/lib/language/catalog";
import type { Language, Phrase } from "@/lib/language/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/misc";
import { Checkbox } from "@/components/ui/misc";

/** Small print mark for the verification state: ✓ verified, AI = not verified AI text, M = manual. */
const mark = (p: Phrase) => (p.verified ? "✓" : p.source === "ai" ? tr("language.sources.ai") : "M");

export function PrintPhrases({ language, phrases }: { language: Language; phrases: Phrase[] }) {
  const t = useTranslations();
  const present = PHRASE_CATEGORIES.filter((c) => phrases.some((p) => p.category === c));
  const [cats, setCats] = useState<string[]>(present);
  const [size, setSize] = useState<"a4" | "a6">("a4");
  const [translit, setTranslit] = useState(true);
  const groups = present.filter((c) => cats.includes(c)).map((c) => ({ c, items: phrases.filter((p) => p.category === c) }));
  const small = size === "a6";

  return (
    <div className="mx-auto max-w-4xl">
      <style>{`@media print { @page { size: ${small ? "A6" : "A4"}; margin: ${small ? "6mm" : "12mm"}; } }`}</style>
      <div className="no-print mb-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" asChild>
            <Link href={`/language/${language.code}`}>
              <ArrowLeft /> {t("language.print.back", { language: language.name })}
            </Link>
          </Button>
          <Button onClick={() => window.print()}>
            <Printer /> {t("common.printOrPdf")}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Segmented value={size} onChange={setSize} options={[{ value: "a4", label: t("language.print.a4") }, { value: "a6", label: t("language.print.a6") }]} />
          <label className="flex items-center gap-2">
            <Checkbox checked={translit} onCheckedChange={(v) => setTranslit(v === true)} /> {t("language.print.translitColumn")}
          </label>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {present.map((c) => (
            <label key={c} className="flex items-center gap-1.5">
              <Checkbox checked={cats.includes(c)} onCheckedChange={(v) => setCats(v === true ? [...cats, c] : cats.filter((x) => x !== c))} /> {c}
            </label>
          ))}
        </div>
      </div>
      <article className={cn("rounded-[16px] bg-white text-[#15181E] shadow-card print:rounded-none print:p-0 print:shadow-none", small ? "mx-auto max-w-[105mm] p-4" : "p-8")}>
        <header className="mb-3 flex items-baseline justify-between border-b-2 border-[#15181E] pb-2">
          <h1 className={cn("font-semibold", small ? "text-lg" : "text-3xl")}>{t("language.print.title", { language: language.name })}</h1>
          <p className="text-[10px] uppercase tracking-wider text-[#61656e]">{t("language.print.legend", { app: APP_NAME })}</p>
        </header>
        <div className={cn("gap-x-6", small ? "columns-1" : "columns-2")}>
          {groups.map((g) => (
            <section key={g.c} className="mb-3 break-inside-avoid-column">
              <h2 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#61656e]">{g.c}</h2>
              <table className={cn("w-full border-collapse", small ? "text-[9px]" : "text-[12px]")}>
                <tbody>
                  {g.items.map((p) => (
                    <tr key={p.id} className="print-break border-b border-[#E7E1D6] align-top">
                      <td className="py-0.5 pr-2">{p.english}</td>
                      <td lang={language.code} className="py-0.5 pr-2 font-semibold">
                        {p.local_text}
                      </td>
                      {translit && <td className="py-0.5 pr-1 text-[#61656e]">{p.transliteration}</td>}
                      <td className="py-0.5 text-right text-[8px] text-[#61656e]">{mark(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
        {!groups.length && <p className="text-sm text-[#61656e]">{t("language.print.pickCategory")}</p>}
      </article>
    </div>
  );
}
