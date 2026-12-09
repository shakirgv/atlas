/**
 * One place for "1 city / 2 cities". Intl.PluralRules picks the form (English has "one" and "other"),
 * so a language with more forms only has to extend the table. Pure: server, browser and tests.
 */
const rules = new Intl.PluralRules("en");

/** "city" to "cities", "memory" to "memories", "box" to "boxes", "day" to "days". */
export function pluralForm(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

/** The word for a count: "city" for 1, "cities" for anything else. Pass `many` for an irregular plural. */
export function pluralWord(n: number, one: string, many = pluralForm(one)): string {
  return rules.select(n) === "one" ? one : many;
}

/** "1 city", "2 cities", "0 cities". */
export function pluralize(n: number, one: string, many = pluralForm(one)): string {
  return `${n} ${pluralWord(n, one, many)}`;
}
