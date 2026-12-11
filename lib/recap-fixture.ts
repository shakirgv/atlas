import { tr } from "@/lib/i18n";
/**
 * A recap fixture shaped like the owner's data: a Russia trip in January 2027 and Kazakhstan in March 2027,
 * both created in 2026, a dream trip, photos whose EXIF dates go back to 2005, and downloaded covers.
 * With `today` in 2026 nothing has been travelled; move `today` past a trip to simulate it as completed.
 * Used by tests/recap.test.ts and the dev preview, never by a real page.
 */
import { DEFAULT_PREFS, type RecapPrefs } from "@/lib/prefs";
import type { RecapInput } from "@/lib/recap";

export function recapFixture(today: string, prefs: Partial<RecapPrefs> = {}): RecapInput {
  const home = { name: "Baku", lat: 40.4093, lng: 49.8671 };
  return {
    stats: {
      today,
      currency: "AZN",
      home,
      trips: [
        { id: "ru", title: "Winter Russia", status: "planning", start: "2027-01-03", end: "2027-01-14", travellers: 1, budget: 4000 },
        { id: "kz", title: "Kazakhstan", status: "planning", start: "2027-03-20", end: "2027-03-30", travellers: 2, budget: null },
        { id: "dream", title: "Patagonia someday", status: "dreaming", start: "2005-02-01", end: "2005-02-20", travellers: null, budget: null },
      ],
      stays: [
        { id: "s-ru", tripId: "ru", code: "RU", arrive: "2027-01-03", depart: "2027-01-14" },
        { id: "s-kz", tripId: "kz", code: "KZ", arrive: "2027-03-20", depart: "2027-03-30" },
        { id: "s-ar", tripId: "dream", code: "AR", arrive: "2005-02-01", depart: "2005-02-20" },
      ],
      cities: [
        { id: "c-msk", tripId: "ru", stayId: "s-ru", name: "Moscow", code: "RU", lat: 55.7558, lng: 37.6173, arrive: "2027-01-03", depart: "2027-01-08", elevation: null },
        { id: "c-spb", tripId: "ru", stayId: "s-ru", name: "Saint Petersburg", code: "RU", lat: 59.9343, lng: 30.3351, arrive: "2027-01-08", depart: "2027-01-14", elevation: null },
        { id: "c-ala", tripId: "kz", stayId: "s-kz", name: "Almaty", code: "KZ", lat: 43.2389, lng: 76.8897, arrive: "2027-03-20", depart: "2027-03-30", elevation: null },
        { id: "c-bue", tripId: "dream", stayId: "s-ar", name: "Buenos Aires", code: "AR", lat: -34.6037, lng: -58.3816, arrive: "2005-02-01", depart: "2005-02-20", elevation: null },
      ],
      places: [
        { id: "p-red", tripId: "ru", cityId: "c-msk", name: "Red Square", code: "RU", category: "sight" },
        { id: "p-tret", tripId: "ru", cityId: "c-msk", name: "Tretyakov Gallery", code: "RU", category: "museum" },
        { id: "p-herm", tripId: "ru", cityId: "c-spb", name: "Hermitage", code: "RU", category: "museum" },
        { id: "p-cafe", tripId: "ru", cityId: "c-spb", name: "Singer Café", code: "RU", category: "cafe" },
        { id: "p-kok", tripId: "kz", cityId: "c-ala", name: "Kok Tobe", code: "KZ", category: "nature" },
      ],
      expenses: [
        { id: "e1", tripId: "ru", code: "RU", category: "accommodation", kind: "actual", amount: 900, date: "2027-01-03", currency: "RUB" },
        { id: "e2", tripId: "ru", code: "RU", category: "food", kind: "actual", amount: 300, date: "2027-01-09", currency: "RUB" },
      ],
      legs: [
        { tripId: "ru", date: "2027-01-03", mode: "flight", km: 1900, fromOffset: 240, toOffset: 180 },
        { tripId: "ru", date: "2027-01-08", mode: "train", km: 700, fromOffset: 180, toOffset: 180 },
        { tripId: "ru", date: "2027-01-14", mode: "flight", km: 2400, fromOffset: 180, toOffset: 240 },
        { tripId: "kz", date: "2027-03-20", mode: "flight", km: 2200, fromOffset: 240, toOffset: 300 },
      ],
      memories: [],
      itinerary: [],
    },
    trips: [
      { id: "ru", createdAt: "2026-10-02T09:00:00Z", coverUrl: null },
      { id: "kz", createdAt: "2026-11-15T09:00:00Z", coverUrl: null },
      { id: "dream", createdAt: "2026-09-01T09:00:00Z", coverUrl: null },
    ],
    places: [
      { id: "p-red", status: "visited", rating: 4, mustSee: true },
      { id: "p-tret", status: "visited", rating: 5, mustSee: false },
      { id: "p-herm", status: "visited", rating: null, mustSee: true },
      { id: "p-cafe", status: "want", rating: 5, mustSee: false },
      { id: "p-kok", status: "planned", rating: null, mustSee: false },
    ],
    memories: [
      { id: "m-snow", tripId: "ru", cityId: "c-msk", date: "2027-01-05", title: "Snow on Red Square", body: "It was **minus nineteen** and the square was silent. We walked until our faces hurt, then found hot tea in GUM and laughed about how unprepared we were for a real Russian winter.", mood: "🥶", favorite: true, isPrivate: false, excluded: false, coverPhotoId: "ph-snow", tmin: -19 },
      { id: "m-train", tripId: "ru", cityId: "c-spb", date: "2027-01-08", title: "Sapsan", body: "Fast train, slow thoughts.", mood: "😊", favorite: false, isPrivate: false, excluded: false, coverPhotoId: null, tmin: -8 },
      { id: "m-secret", tripId: "ru", cityId: "c-spb", date: "2027-01-10", title: tr("memories.card.private"), body: "A very long private note that must never be featured, shared or counted anywhere in the recap story at all, whatever its length is.", mood: "😢", favorite: true, isPrivate: true, excluded: false, coverPhotoId: null, tmin: -30 },
      { id: "m-out", tripId: "ru", cityId: "c-spb", date: "2027-01-11", title: "Left out", body: "Marked as left out of the recap.", mood: "😊", favorite: false, isPrivate: false, excluded: true, coverPhotoId: null, tmin: null },
      { id: "m-hermitage", tripId: "ru", cityId: "c-spb", date: "2027-01-12", title: null, body: "Cats in the Hermitage basement.", mood: "😊", favorite: false, isPrivate: false, excluded: false, coverPhotoId: null, tmin: -6 },
    ],
    photos: [
      // Mine, on memories: dated by the memory, although the camera says 2005 / 2010.
      { id: "ph-snow", url: "https://example.test/snow.webp", thumbUrl: "https://example.test/snow_t.webp", caption: "Red Square in snow", memoryId: "m-snow", placeId: null, takenAt: "2005-07-01T10:00:00Z", useOwnDate: false, source: "upload", attribution: null, order: 0 },
      { id: "ph-train", url: "https://example.test/train.webp", thumbUrl: null, caption: null, memoryId: "m-train", placeId: null, takenAt: "2010-03-03T10:00:00Z", useOwnDate: false, source: "upload", attribution: null, order: 0 },
      // A place photo I added: the year of the place visit.
      { id: "ph-herm", url: "https://example.test/herm.webp", thumbUrl: null, caption: "Hermitage stairs", memoryId: null, placeId: "p-herm", takenAt: null, useOwnDate: false, source: "upload", attribution: null, order: 0 },
      // Private and left-out memories give nothing.
      { id: "ph-secret", url: "https://example.test/secret.webp", thumbUrl: null, caption: "secret", memoryId: "m-secret", placeId: null, takenAt: null, useOwnDate: false, source: "upload", attribution: null, order: 0 },
      { id: "ph-out", url: "https://example.test/out.webp", thumbUrl: null, caption: null, memoryId: "m-out", placeId: null, takenAt: null, useOwnDate: false, source: "upload", attribution: null, order: 0 },
      // Downloaded covers, never mine.
      { id: "ph-wiki", url: "https://example.test/wiki.webp", thumbUrl: null, caption: "Moscow skyline", memoryId: null, placeId: "p-red", takenAt: null, useOwnDate: false, source: "wikimedia", attribution: "Wikimedia Commons, CC BY-SA", order: 0 },
      { id: "ph-unsplash", url: "https://example.test/unsplash.webp", thumbUrl: null, caption: null, memoryId: null, placeId: "p-tret", takenAt: null, useOwnDate: false, source: "upload", attribution: "Photo by someone on Unsplash", order: 0 },
      // EXIF-only years: a photo that isn't attached to anything I recorded.
      { id: "ph-2014", url: "https://example.test/2014.webp", thumbUrl: null, caption: null, memoryId: null, placeId: null, takenAt: "2014-05-05T10:00:00Z", useOwnDate: true, source: "upload", attribution: null, order: 0 },
    ],
    prep: [
      { tripId: "ru", bookings: 3, packed: 12, packing: 20, docsReady: 1, docs: 1 },
      { tripId: "kz", bookings: 1, packed: 0, packing: 0, docsReady: 0, docs: 1 },
    ],
    climate: { "c-msk": [-10, -10, -5, 1, 7, 11, 13, 12, 7, 2, -3, -7], "c-spb": [-8, -9, -5, 0, 6, 11, 14, 12, 8, 3, -2, -6] },
    cityModes: { "c-msk": "flight", "c-spb": "train", "c-ala": "flight" },
    expenseCities: { e1: "c-msk", e2: "c-spb" },
    prefs: { ...DEFAULT_PREFS.recap, ...prefs },
  };
}
