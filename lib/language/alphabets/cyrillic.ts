import type { AlphabetConfig } from "./types";

/**
 * Russian Cyrillic, plus the extra letters Kazakh uses. Sound hints are approximate, for English and
 * Azerbaijani speakers. `falseFriend` marks letters that look like a Latin letter but sound different.
 */
export const RUSSIAN_CYRILLIC: AlphabetConfig = {
  script: "Cyrillic",
  name: "Russian Cyrillic",
  letters: [
    { letter: "А а", sound: "a", hint: "like 'a' in 'father', Azerbaijani 'a'", example: "Адрес", exampleMeaning: "address", exampleTranslit: "adres" },
    { letter: "Б б", sound: "b", hint: "like 'b' in 'bed'", example: "Билет", exampleMeaning: "ticket", exampleTranslit: "bilet" },
    { letter: "В в", sound: "v", hint: "like 'v' in 'van', not 'b'", example: "Вход", exampleMeaning: "entrance", exampleTranslit: "vkhod", falseFriend: "Looks like B, sounds like v" },
    { letter: "Г г", sound: "g", hint: "like 'g' in 'go', Azerbaijani 'q'", example: "Город", exampleMeaning: "city", exampleTranslit: "gorod" },
    { letter: "Д д", sound: "d", hint: "like 'd' in 'dog'", example: "Да", exampleMeaning: "yes", exampleTranslit: "da" },
    { letter: "Е е", sound: "ye", hint: "like 'ye' in 'yes', Azerbaijani 'ye'", example: "Еда", exampleMeaning: "food", exampleTranslit: "yeda", falseFriend: "Looks like E, sounds like ye" },
    { letter: "Ё ё", sound: "yo", hint: "like 'yo' in 'yogurt'; often written without dots as Е", example: "Ёлка", exampleMeaning: "fir tree", exampleTranslit: "yolka" },
    { letter: "Ж ж", sound: "zh", hint: "like 'j' in French 'jour', close to Azerbaijani 'j'", example: "Жить", exampleMeaning: "to live", exampleTranslit: "zhit'" },
    { letter: "З з", sound: "z", hint: "like 'z' in 'zoo'", example: "Закрыто", exampleMeaning: "closed", exampleTranslit: "zakryto" },
    { letter: "И и", sound: "i", hint: "like 'ee' in 'see', Azerbaijani 'i'", example: "Или", exampleMeaning: "or", exampleTranslit: "ili", falseFriend: "Looks like a mirrored N, sounds like ee" },
    { letter: "Й й", sound: "y", hint: "short 'y' as in 'boy', Azerbaijani 'y'", example: "Чай", exampleMeaning: "tea", exampleTranslit: "chay" },
    { letter: "К к", sound: "k", hint: "like 'k' in 'kite'", example: "Касса", exampleMeaning: "ticket office", exampleTranslit: "kassa" },
    { letter: "Л л", sound: "l", hint: "like 'l' in 'lamp'", example: "Лето", exampleMeaning: "summer", exampleTranslit: "leto" },
    { letter: "М м", sound: "m", hint: "like 'm' in 'map'", example: "Метро", exampleMeaning: "metro", exampleTranslit: "metro" },
    { letter: "Н н", sound: "n", hint: "like 'n' in 'no'", example: "Нет", exampleMeaning: "no", exampleTranslit: "net", falseFriend: "Looks like H, sounds like n" },
    { letter: "О о", sound: "o", hint: "like 'o' in 'more'; unstressed it sounds closer to 'a'", example: "Открыто", exampleMeaning: "open", exampleTranslit: "otkryto" },
    { letter: "П п", sound: "p", hint: "like 'p' in 'pen'", example: "Привет", exampleMeaning: "hi", exampleTranslit: "privet", falseFriend: "Looks like Greek pi, sounds like p" },
    { letter: "Р р", sound: "r", hint: "rolled 'r', like Azerbaijani 'r'", example: "Ресторан", exampleMeaning: "restaurant", exampleTranslit: "restoran", falseFriend: "Looks like P, sounds like r" },
    { letter: "С с", sound: "s", hint: "like 's' in 'sun'", example: "Стоп", exampleMeaning: "stop", exampleTranslit: "stop", falseFriend: "Looks like C, sounds like s" },
    { letter: "Т т", sound: "t", hint: "like 't' in 'top'", example: "Туалет", exampleMeaning: "toilet", exampleTranslit: "tualet" },
    { letter: "У у", sound: "u", hint: "like 'oo' in 'food', Azerbaijani 'u'", example: "Улица", exampleMeaning: "street", exampleTranslit: "ulitsa", falseFriend: "Looks like y, sounds like oo" },
    { letter: "Ф ф", sound: "f", hint: "like 'f' in 'fun'", example: "Фото", exampleMeaning: "photo", exampleTranslit: "foto" },
    { letter: "Х х", sound: "kh", hint: "like 'ch' in Scottish 'loch', Azerbaijani 'x'", example: "Хлеб", exampleMeaning: "bread", exampleTranslit: "khleb", falseFriend: "Looks like X, sounds like kh" },
    { letter: "Ц ц", sound: "ts", hint: "like 'ts' in 'cats'", example: "Центр", exampleMeaning: "centre", exampleTranslit: "tsentr" },
    { letter: "Ч ч", sound: "ch", hint: "like 'ch' in 'cheese', Azerbaijani 'ç'", example: "Час", exampleMeaning: "hour", exampleTranslit: "chas" },
    { letter: "Ш ш", sound: "sh", hint: "like 'sh' in 'shop', Azerbaijani 'ş'", example: "Школа", exampleMeaning: "school", exampleTranslit: "shkola" },
    { letter: "Щ щ", sound: "shch", hint: "a long soft 'sh', as in 'fresh sheep'", example: "Борщ", exampleMeaning: "borscht", exampleTranslit: "borshch" },
    { letter: "Ъ ъ", sound: "(hard sign)", hint: "no sound; a short break before the next vowel", example: "Подъезд", exampleMeaning: "entrance (of a building)", exampleTranslit: "pod'yezd" },
    { letter: "Ы ы", sound: "y", hint: "like Azerbaijani 'ı', between 'i' and 'u'", example: "Выход", exampleMeaning: "exit", exampleTranslit: "vykhod" },
    { letter: "Ь ь", sound: "(soft sign)", hint: "no sound; softens the consonant before it", example: "Соль", exampleMeaning: "salt", exampleTranslit: "sol'" },
    { letter: "Э э", sound: "e", hint: "like 'e' in 'bet', Azerbaijani 'e'", example: "Это", exampleMeaning: "this", exampleTranslit: "eto" },
    { letter: "Ю ю", sound: "yu", hint: "like 'you'", example: "Юг", exampleMeaning: "south", exampleTranslit: "yug" },
    { letter: "Я я", sound: "ya", hint: "like 'ya' in 'yard'", example: "Я", exampleMeaning: "I", exampleTranslit: "ya", falseFriend: "Looks like a mirrored R, sounds like ya" },
  ],
  signWords: [
    { word: "Метро", translit: "metro", meaning: "Metro" },
    { word: "Выход", translit: "vykhod", meaning: "Exit" },
    { word: "Вход", translit: "vkhod", meaning: "Entrance" },
    { word: "Касса", translit: "kassa", meaning: "Ticket office / cashier" },
    { word: "Аптека", translit: "apteka", meaning: "Pharmacy" },
    { word: "Туалет", translit: "tualet", meaning: "Toilet" },
    { word: "Открыто", translit: "otkryto", meaning: "Open" },
    { word: "Закрыто", translit: "zakryto", meaning: "Closed" },
    { word: "Ресторан", translit: "restoran", meaning: "Restaurant" },
    { word: "Вокзал", translit: "vokzal", meaning: "Railway station" },
    { word: "Больница", translit: "bol'nitsa", meaning: "Hospital" },
    { word: "Остановка", translit: "ostanovka", meaning: "Stop (bus/tram)" },
  ],
};

/** Kazakh Cyrillic: the Russian letters plus nine of its own. */
export const KAZAKH_EXTRA: AlphabetConfig["letters"] = [
  { letter: "Ә ә", sound: "ä", hint: "like 'a' in 'cat', Azerbaijani 'ə'", example: "Әже", exampleMeaning: "grandmother", exampleTranslit: "äzhe" },
  { letter: "Ғ ғ", sound: "gh", hint: "a soft throaty 'g', Azerbaijani 'ğ'", example: "Ғарыш", exampleMeaning: "space", exampleTranslit: "gharysh" },
  { letter: "Қ қ", sound: "q", hint: "a deep 'k' from the back of the throat", example: "Қала", exampleMeaning: "city", exampleTranslit: "qala" },
  { letter: "Ң ң", sound: "ng", hint: "like 'ng' in 'sing'", example: "Таң", exampleMeaning: "dawn", exampleTranslit: "tang" },
  { letter: "Ө ө", sound: "ö", hint: "like German 'ö', Azerbaijani 'ö'", example: "Өмір", exampleMeaning: "life", exampleTranslit: "ömir" },
  { letter: "Ұ ұ", sound: "u", hint: "a short back 'u', as in 'put'", example: "Ұшақ", exampleMeaning: "plane", exampleTranslit: "ushaq" },
  { letter: "Ү ү", sound: "ü", hint: "like German 'ü', Azerbaijani 'ü'", example: "Үй", exampleMeaning: "house", exampleTranslit: "üy", falseFriend: "Looks like Y, sounds like ü" },
  { letter: "Һ һ", sound: "h", hint: "like 'h' in 'hat', Azerbaijani 'h'", example: "Һәм", exampleMeaning: "and", exampleTranslit: "häm", falseFriend: "Looks like h, and it is h" },
  { letter: "І і", sound: "i", hint: "a short 'i' as in 'bit'", example: "Іс", exampleMeaning: "matter", exampleTranslit: "is" },
];

export const KAZAKH_CYRILLIC: AlphabetConfig = {
  script: "Cyrillic",
  name: "Kazakh Cyrillic",
  letters: [...RUSSIAN_CYRILLIC.letters, ...KAZAKH_EXTRA],
  signWords: [
    { word: "Кіру", translit: "kiru", meaning: "Entrance" },
    { word: "Шығу", translit: "shyghu", meaning: "Exit" },
    { word: "Дәріхана", translit: "därikhana", meaning: "Pharmacy" },
    { word: "Касса", translit: "kassa", meaning: "Ticket office / cashier" },
    { word: "Ашық", translit: "ashyq", meaning: "Open" },
    { word: "Жабық", translit: "zhabyq", meaning: "Closed" },
    { word: "Әуежай", translit: "äuezhay", meaning: "Airport" },
    { word: "Аялдама", translit: "ayaldama", meaning: "Stop (bus)" },
  ],
};
