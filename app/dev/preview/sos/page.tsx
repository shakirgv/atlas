import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { emergencyPhrases, taxiPhrase } from "@/lib/language/emergency";
import type { SosData } from "@/lib/sos";
import { SosPage } from "@/components/sos/sos-page";

export const metadata: Metadata = { title: "Preview: SOS" };

/** Development-only: the SOS page for "Russia Winter 2027" on 22 January 2027, from fixed data. Add ?today= to move the date. */
export default function SosPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <SosPage preview={{ data: RUSSIA, today: "2027-01-22" }} />;
}

const RUSSIA: SosData = {
  version: 1,
  generatedAt: "2027-01-22T08:00:00.000Z",
  home: { city: "Baku", tz: "Asia/Baku" },
  passportCountry: "AZ",
  contacts: [{ id: "c1", name: "Leyla", relation: "Sister", phone: "+994 50 123 45 67", whatsapp: true, telegram: "@leyla" }],
  checklists: {},
  ai: false,
  hasPin: true,
  phrases: { ru: { name: "Russian", list: emergencyPhrases("ru", []), taxi: taxiPhrase("ru", []) } },
  trips: [
    {
      id: "t1",
      title: "Russia Winter 2027",
      start: "2027-01-20",
      end: "2027-02-02",
      countries: [
        {
          id: "c1",
          code: "RU",
          name: "Russia",
          arrive: "2027-01-20",
          depart: "2027-02-02",
          numbers: { general: "112", police: "102", ambulance: "103", fire: "101" },
          embassy: { name: "Embassy of Azerbaijan in Moscow", phone: "+7 495 000 00 00", emergencyPhone: "+7 900 000 00 00", email: "moscow@example.org", address: "Leontyevsky per., 16, Moscow", url: null },
          languages: ["ru"],
        },
      ],
      cities: [
        { id: "msk", countryId: "c1", name: "Moscow", arrive: "2027-01-20", depart: "2027-01-26", tz: "Europe/Moscow", lat: 55.75, lng: 37.62 },
        { id: "spb", countryId: "c1", name: "Saint Petersburg", arrive: "2027-01-26", depart: "2027-02-02", tz: "Europe/Moscow", lat: 59.94, lng: 30.31 },
      ],
      stays: [
        { id: "h1", title: "Hotel Tverskaya", address: "Tverskaya St, 3, Moscow", localAddress: "Тверская ул., 3, Москва", translit: "Tverskaya ul., 3, Moskva", phone: "+7 495 111 11 11", lat: 55.757, lng: 37.613, checkIn: "2027-01-20", checkOut: "2027-01-26", cityId: "msk", countryId: "c1" },
        { id: "h2", title: "Hotel Neva", address: "Nevsky Prospekt, 10, Saint Petersburg", localAddress: null, translit: null, phone: null, lat: 59.936, lng: 30.317, checkIn: "2027-01-26", checkOut: "2027-02-02", cityId: "spb", countryId: "c1" },
      ],
      transport: [{ id: "f1", type: "flight", title: "SU 1855 LED → GYD", departLocal: "2027-02-02T10:00", tz: "Europe/Moscow", fromName: "Pulkovo", fromCode: "LED", fromCity: "Saint Petersburg", lat: 59.8, lng: 30.26 }],
      places: [{ id: "p1", name: "Red Square", address: "Red Square, Moscow", localAddress: "Красная площадь, Москва", translit: "Krasnaya ploshchad', Moskva", lat: 55.754, lng: 37.62, cityId: "msk" }],
    },
  ],
};
