import { tr } from "@/lib/i18n";
/**
 * Open data bundled with Atlas, and the outside services it reads, with their licenses: listed in
 * Settings → About → Data sources. Add a row whenever a dataset is bundled.
 */
export type DataSource = {
  name: string;
  /** What Atlas uses it for. */
  use: string;
  /** Who publishes it. */
  by: string;
  license: string;
  licenseUrl: string | null;
  url: string;
  /** Where the bundled copy lives, for bundled data. */
  file?: string;
  kind: "bundled" | "service";
};

export const DATA_SOURCES: DataSource[] = [
  {
    get name() { return tr("bookings.flights.statAirports"); },
    use: "Airport search, codes, cities, coordinates and time zones for bookings and the flight log",
    by: "mwgg/Airports",
    license: "MIT",
    licenseUrl: "https://github.com/mwgg/Airports/blob/master/LICENSE",
    url: "https://github.com/mwgg/Airports",
    file: "data/airports.json",
    kind: "bundled",
  },
  {
    get name() { return tr("bookings.flights.statAirlines"); },
    use: "Airline names and codes in the flight log. Kept as its own file; no logos or trademarks are shown",
    by: "OpenFlights.org contributors",
    license: "Open Database License (ODbL) 1.0",
    licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
    url: "https://openflights.org/data",
    file: "data/airlines.openflights.json",
    kind: "bundled",
  },
  {
    get name() { return tr("settings.about.sources.unescoSites.name"); },
    use: "The UNESCO collection in Stats → Collections: name, country, coordinates, type (cultural, natural, mixed), inscription year and area. A snapshot, rebuilt by scripts/gen-collections.mjs; its date is in data/collections.meta.json",
    by: "Wikidata contributors",
    license: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    url: "https://www.wikidata.org/wiki/Q9259",
    file: "data/unesco-sites.json",
    kind: "bundled",
  },
  {
    get name() { return tr("settings.about.sources.capitals.name"); },
    use: "The Capitals collection in Stats → Collections: each sovereign country's current capital with its coordinates. A snapshot, rebuilt by scripts/gen-collections.mjs",
    by: "Wikidata contributors",
    license: "CC0 1.0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    url: "https://www.wikidata.org/wiki/Property:P36",
    file: "data/capitals.json",
    kind: "bundled",
  },
  {
    get name() { return tr("common.countries"); },
    use: "Country names, codes, capitals, currencies and languages",
    by: "mledoze/countries (world-countries)",
    license: "Open Database License (ODbL) 1.0",
    licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
    url: "https://github.com/mledoze/countries",
    file: "lib/data/countries.json",
    kind: "bundled",
  },
  {
    get name() { return tr("settings.about.sources.countryShapes.name"); },
    use: "Country outlines on the maps",
    by: "Natural Earth, via world-atlas",
    license: "Public domain",
    licenseUrl: "https://www.naturalearthdata.com/about/terms-of-use/",
    url: "https://github.com/topojson/world-atlas",
    kind: "bundled",
  },
  {
    get name() { return tr("settings.about.sources.visaSuggestions.name"); },
    use: "Unverified visa hints by passport",
    by: "Ilya Ilyankou (passport-index-dataset)",
    license: "MIT",
    licenseUrl: "https://github.com/ilyankou/passport-index-dataset/blob/master/LICENSE",
    url: "https://github.com/ilyankou/passport-index-dataset",
    file: "lib/data/visa-suggestions-az.json",
    kind: "bundled",
  },
  {
    get name() { return tr("settings.about.sources.mapTiles.name"); },
    use: "Base maps and labels",
    by: "TomTom",
    license: "TomTom terms of use",
    licenseUrl: "https://www.tomtom.com/legal/",
    url: "https://developer.tomtom.com/",
    kind: "service",
  },
  {
    get name() { return tr("settings.about.sources.holidays.name"); },
    use: "Holidays in the Events section",
    by: "Nager.Date",
    license: "MIT",
    licenseUrl: "https://github.com/nager/Nager.Date/blob/main/LICENSE.md",
    url: "https://date.nager.at",
    kind: "service",
  },
  {
    get name() { return tr("settings.about.sources.dishSuggestions.name"); },
    use: "“Suggest dishes with AI” in the Food log: a country's iconic dishes, written by Claude on your own API key, labeled AI suggestions and saved only after you confirm. Not checked by anyone",
    by: "Anthropic (Claude)",
    license: "Anthropic Commercial Terms of Service",
    licenseUrl: "https://www.anthropic.com/legal/commercial-terms",
    url: "https://www.anthropic.com/claude",
    kind: "service",
  },
];
