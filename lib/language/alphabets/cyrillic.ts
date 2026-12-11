import { tr } from "@/lib/i18n";
import type { AlphabetConfig } from "./types";

/**
 * Russian Cyrillic, plus the extra letters Kazakh uses. Sound hints are approximate, for English and
 * Azerbaijani speakers. `falseFriend` marks letters that look like a Latin letter but sound different.
 */
export const RUSSIAN_CYRILLIC: AlphabetConfig = {
  script: "Cyrillic",
  get name() { return tr("language.alphabet.names.ru"); },
  letters: [
    { letter: "А а", sound: "a", get hint() { return tr("language.alphabet.letter.А.hint"); }, example: "Адрес", exampleMeaning: "address", exampleTranslit: "adres" },
    { letter: "Б б", sound: "b", get hint() { return tr("language.alphabet.letter.Б.hint"); }, example: "Билет", exampleMeaning: "ticket", exampleTranslit: "bilet" },
    { letter: "В в", sound: "v", get hint() { return tr("language.alphabet.letter.В.hint"); }, example: "Вход", exampleMeaning: "entrance", exampleTranslit: "vkhod", falseFriend: "Looks like B, sounds like v" },
    { letter: "Г г", sound: "g", get hint() { return tr("language.alphabet.letter.Г.hint"); }, example: "Город", exampleMeaning: "city", exampleTranslit: "gorod" },
    { letter: "Д д", sound: "d", get hint() { return tr("language.alphabet.letter.Д.hint"); }, example: "Да", exampleMeaning: "yes", exampleTranslit: "da" },
    { letter: "Е е", sound: "ye", get hint() { return tr("language.alphabet.letter.Е.hint"); }, example: "Еда", exampleMeaning: "food", exampleTranslit: "yeda", falseFriend: "Looks like E, sounds like ye" },
    { letter: "Ё ё", sound: "yo", get hint() { return tr("language.alphabet.letter.Ё.hint"); }, example: "Ёлка", exampleMeaning: "fir tree", exampleTranslit: "yolka" },
    { letter: "Ж ж", sound: "zh", get hint() { return tr("language.alphabet.letter.Ж.hint"); }, example: "Жить", exampleMeaning: "to live", exampleTranslit: "zhit'" },
    { letter: "З з", sound: "z", get hint() { return tr("language.alphabet.letter.З.hint"); }, example: "Закрыто", exampleMeaning: "closed", exampleTranslit: "zakryto" },
    { letter: "И и", sound: "i", get hint() { return tr("language.alphabet.letter.И.hint"); }, example: "Или", exampleMeaning: "or", exampleTranslit: "ili", falseFriend: "Looks like a mirrored N, sounds like ee" },
    { letter: "Й й", sound: "y", get hint() { return tr("language.alphabet.letter.Й.hint"); }, example: "Чай", exampleMeaning: "tea", exampleTranslit: "chay" },
    { letter: "К к", sound: "k", get hint() { return tr("language.alphabet.letter.К.hint"); }, example: "Касса", exampleMeaning: "ticket office", exampleTranslit: "kassa" },
    { letter: "Л л", sound: "l", get hint() { return tr("language.alphabet.letter.Л.hint"); }, example: "Лето", exampleMeaning: "summer", exampleTranslit: "leto" },
    { letter: "М м", sound: "m", get hint() { return tr("language.alphabet.letter.М.hint"); }, example: "Метро", exampleMeaning: "metro", exampleTranslit: "metro" },
    { letter: "Н н", sound: "n", get hint() { return tr("language.alphabet.letter.Н.hint"); }, example: "Нет", exampleMeaning: "no", exampleTranslit: "net", falseFriend: "Looks like H, sounds like n" },
    { letter: "О о", sound: "o", get hint() { return tr("language.alphabet.letter.О.hint"); }, example: "Открыто", exampleMeaning: "open", exampleTranslit: "otkryto" },
    { letter: "П п", sound: "p", get hint() { return tr("language.alphabet.letter.П.hint"); }, example: "Привет", exampleMeaning: "hi", exampleTranslit: "privet", falseFriend: "Looks like Greek pi, sounds like p" },
    { letter: "Р р", sound: "r", get hint() { return tr("language.alphabet.letter.Р.hint"); }, example: "Ресторан", exampleMeaning: "restaurant", exampleTranslit: "restoran", falseFriend: "Looks like P, sounds like r" },
    { letter: "С с", sound: "s", get hint() { return tr("language.alphabet.letter.С.hint"); }, example: "Стоп", exampleMeaning: "stop", exampleTranslit: "stop", falseFriend: "Looks like C, sounds like s" },
    { letter: "Т т", sound: "t", get hint() { return tr("language.alphabet.letter.Т.hint"); }, example: "Туалет", exampleMeaning: "toilet", exampleTranslit: "tualet" },
    { letter: "У у", sound: "u", get hint() { return tr("language.alphabet.letter.У.hint"); }, example: "Улица", exampleMeaning: "street", exampleTranslit: "ulitsa", falseFriend: "Looks like y, sounds like oo" },
    { letter: "Ф ф", sound: "f", get hint() { return tr("language.alphabet.letter.Ф.hint"); }, example: "Фото", exampleMeaning: "photo", exampleTranslit: "foto" },
    { letter: "Х х", sound: "kh", get hint() { return tr("language.alphabet.letter.Х.hint"); }, example: "Хлеб", exampleMeaning: "bread", exampleTranslit: "khleb", falseFriend: "Looks like X, sounds like kh" },
    { letter: "Ц ц", sound: "ts", get hint() { return tr("language.alphabet.letter.Ц.hint"); }, example: "Центр", exampleMeaning: "centre", exampleTranslit: "tsentr" },
    { letter: "Ч ч", sound: "ch", get hint() { return tr("language.alphabet.letter.Ч.hint"); }, example: "Час", exampleMeaning: "hour", exampleTranslit: "chas" },
    { letter: "Ш ш", sound: "sh", get hint() { return tr("language.alphabet.letter.Ш.hint"); }, example: "Школа", exampleMeaning: "school", exampleTranslit: "shkola" },
    { letter: "Щ щ", sound: "shch", get hint() { return tr("language.alphabet.letter.Щ.hint"); }, example: "Борщ", exampleMeaning: "borscht", exampleTranslit: "borshch" },
    { letter: "Ъ ъ", sound: "(hard sign)", get hint() { return tr("language.alphabet.letter.Ъ.hint"); }, example: "Подъезд", exampleMeaning: "entrance (of a building)", exampleTranslit: "pod'yezd" },
    { letter: "Ы ы", sound: "y", get hint() { return tr("language.alphabet.letter.Ы.hint"); }, example: "Выход", exampleMeaning: "exit", exampleTranslit: "vykhod" },
    { letter: "Ь ь", sound: "(soft sign)", get hint() { return tr("language.alphabet.letter.Ь.hint"); }, example: "Соль", exampleMeaning: "salt", exampleTranslit: "sol'" },
    { letter: "Э э", sound: "e", get hint() { return tr("language.alphabet.letter.Э.hint"); }, example: "Это", exampleMeaning: "this", exampleTranslit: "eto" },
    { letter: "Ю ю", sound: "yu", get hint() { return tr("language.alphabet.letter.Ю.hint"); }, example: "Юг", exampleMeaning: "south", exampleTranslit: "yug" },
    { letter: "Я я", sound: "ya", get hint() { return tr("language.alphabet.letter.Я.hint"); }, example: "Я", exampleMeaning: "I", exampleTranslit: "ya", falseFriend: "Looks like a mirrored R, sounds like ya" },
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
  { letter: "Ә ә", sound: "ä", get hint() { return tr("language.alphabet.letter.Ә.hint"); }, example: "Әже", exampleMeaning: "grandmother", exampleTranslit: "äzhe" },
  { letter: "Ғ ғ", sound: "gh", get hint() { return tr("language.alphabet.letter.Ғ.hint"); }, example: "Ғарыш", exampleMeaning: "space", exampleTranslit: "gharysh" },
  { letter: "Қ қ", sound: "q", get hint() { return tr("language.alphabet.letter.Қ.hint"); }, example: "Қала", exampleMeaning: "city", exampleTranslit: "qala" },
  { letter: "Ң ң", sound: "ng", get hint() { return tr("language.alphabet.letter.Ң.hint"); }, example: "Таң", exampleMeaning: "dawn", exampleTranslit: "tang" },
  { letter: "Ө ө", sound: "ö", get hint() { return tr("language.alphabet.letter.Ө.hint"); }, example: "Өмір", exampleMeaning: "life", exampleTranslit: "ömir" },
  { letter: "Ұ ұ", sound: "u", get hint() { return tr("language.alphabet.letter.Ұ.hint"); }, example: "Ұшақ", exampleMeaning: "plane", exampleTranslit: "ushaq" },
  { letter: "Ү ү", sound: "ü", get hint() { return tr("language.alphabet.letter.Ү.hint"); }, example: "Үй", exampleMeaning: "house", exampleTranslit: "üy", falseFriend: "Looks like Y, sounds like ü" },
  { letter: "Һ һ", sound: "h", get hint() { return tr("language.alphabet.letter.Һ.hint"); }, example: "Һәм", exampleMeaning: "and", exampleTranslit: "häm", falseFriend: "Looks like h, and it is h" },
  { letter: "І і", sound: "i", get hint() { return tr("language.alphabet.letter.І.hint"); }, example: "Іс", exampleMeaning: "matter", exampleTranslit: "is" },
];

export const KAZAKH_CYRILLIC: AlphabetConfig = {
  script: "Cyrillic",
  get name() { return tr("language.alphabet.names.kk"); },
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
