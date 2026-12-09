import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getScope } from "@/lib/scope";
import { combinedNotes } from "@/lib/country-notes";
import { PrintCountryCard } from "@/components/countries/print-country-card";
import { phrasesForCountry } from "@/actions/language";

export const metadata: Metadata = { title: "Country card" };

export default async function CountryCardPage({ params }: PageProps<"/countries/[id]/card">) {
  const { id } = await params;
  const { supabase } = await getScope();
  const { data: tc } = await supabase.from("trip_countries").select("country_code, notes").eq("id", id).maybeSingle();
  if (!tc) notFound();
  const code = tc.country_code.trim();
  const [{ data: override }, phrases] = await Promise.all([supabase.from("country_info_overrides").select("*").eq("country_code", code).maybeSingle(), phrasesForCountry(code)]);
  return <PrintCountryCard code={code} countryId={id} override={override} notes={combinedNotes(tc.notes, override?.notes)} phrases={phrases.ok ? phrases.data.languages : []} />;
}
