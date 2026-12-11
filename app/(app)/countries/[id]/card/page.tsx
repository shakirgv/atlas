import { tr } from "@/lib/i18n";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getScope } from "@/lib/scope";
import { cityInfoLines, readCityInfo } from "@/lib/city-info";
import { combinedNotes } from "@/lib/country-notes";
import { PrintCountryCard } from "@/components/countries/print-country-card";
import { phrasesForCountry } from "@/actions/language";

export const metadata: Metadata = { get title() { return tr("pageTitles.countryCard"); } };

export default async function CountryCardPage({ params }: PageProps<"/countries/[id]/card">) {
  const { id } = await params;
  const { supabase } = await getScope();
  const { data: tc } = await supabase.from("trip_countries").select("country_code, notes").eq("id", id).maybeSingle();
  if (!tc) notFound();
  const code = tc.country_code.trim();
  const [{ data: override }, phrases, { data: cityRows }] = await Promise.all([
    supabase.from("country_info_overrides").select("*").eq("country_code", code).maybeSingle(),
    phrasesForCountry(code),
    // select("*"): local_info only exists once 019 has run.
    supabase.from("cities").select("*").eq("trip_country_id", id).order("order_index"),
  ]);
  const cities = (cityRows ?? []).map((c) => ({ id: c.id, name: c.name, lines: cityInfoLines(readCityInfo((c as { local_info?: unknown }).local_info)) })).filter((c) => c.lines.length);
  return <PrintCountryCard code={code} countryId={id} override={override} notes={combinedNotes(tc.notes, override?.notes)} phrases={phrases.ok ? phrases.data.languages : []} cities={cities} />;
}
