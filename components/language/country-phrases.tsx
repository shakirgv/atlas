"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Info, Languages, Siren } from "lucide-react";
import { phrasesForCountry, type CountryPhrases } from "@/actions/language";
import type { Phrase } from "@/lib/language/types";
import { useSpeech } from "@/lib/language/speech";
import { FullscreenPhrase, PhraseLine } from "./phrase-bits";

type Group = CountryPhrases["languages"][number];

/**
 * A view of the shared phrasebook for one country: the favorites (Essentials, city pages) or the
 * Emergency category (SOS). There are no per-country copies: edits happen on the Language page.
 */
export function CountryPhraseList({ cca2, kind, title }: { cca2: string; kind: "favorites" | "emergency"; title?: string }) {
  const t = useTranslations();
  const [data, setData] = useState<CountryPhrases | null>(null);
  useEffect(() => {
    let live = true;
    phrasesForCountry(cca2).then((r) => live && r.ok && setData(r.data));
    return () => {
      live = false;
    };
  }, [cca2]);
  if (!data || data.migrationNeeded || !data.languages.length) return null;
  const Icon = kind === "emergency" ? Siren : Languages;
  return (
    <section className="card flex flex-col gap-2 p-5" aria-label={title ?? (kind === "emergency" ? t("language.countryPhrases.sos") : t("language.countryPhrases.phrases"))}>
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Icon className="size-5 text-accent" /> {title ?? (kind === "emergency" ? t("language.countryPhrases.sos") : t("language.countryPhrases.phrases"))}
      </h2>
      {data.languages.map((g) => (
        <LanguageGroup key={g.code} g={g} kind={kind} showTranslit={data.showTranslit} multi={data.languages.length > 1} />
      ))}
    </section>
  );
}

function LanguageGroup({ g, kind, showTranslit, multi }: { g: Group; kind: "favorites" | "emergency"; showTranslit: boolean; multi: boolean }) {
  const t = useTranslations();
  const speaker = useSpeech(g.code);
  const [full, setFull] = useState<Phrase | null>(null);
  const list = kind === "emergency" ? g.emergency : g.favorites;
  return (
    <div>
      {multi && <h3 className="mt-1 text-sm font-semibold">{g.name}</h3>}
      {list.length ? (
        <ul className="divide-y divide-border">
          {list.map((p) => (
            <PhraseLine key={p.id} phrase={p} speaker={speaker} showTranslit={showTranslit} onFullscreen={setFull} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{kind === "emergency" ? t("language.countryPhrases.noEmergency", { language: g.name }) : t("language.countryPhrases.none", { language: g.name })}</p>
      )}
      {speaker.available === false && list.length > 0 && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-muted">
          <Info className="mt-0.5 size-3.5 shrink-0" /> {speaker.hint}
        </p>
      )}
      <Link href={`/language/${g.code}`} className="mt-1 inline-block text-sm text-accent">
        {g.total ? t("language.countryPhrases.openPhrasebook", { language: g.name, count: g.total }) : t("language.countryPhrases.startPhrasebook", { language: g.name })}
      </Link>
      <FullscreenPhrase phrase={full} speaker={speaker} showTranslit={showTranslit} onClose={() => setFull(null)} />
    </div>
  );
}
