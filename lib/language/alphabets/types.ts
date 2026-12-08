export type AlphabetLetter = {
  /** Upper and lower case, e.g. "Ж ж". The first character is the progress key. */
  letter: string;
  /** Short sound label for the quiz answers ("zh"). */
  sound: string;
  /** Approximate English/Azerbaijani hint. */
  hint: string;
  example: string;
  exampleMeaning: string;
  exampleTranslit: string;
  falseFriend?: string;
};

export type SignWord = { word: string; translit: string; meaning: string };

export type AlphabetConfig = { script: string; name: string; letters: AlphabetLetter[]; signWords: SignWord[] };
