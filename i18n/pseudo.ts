import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { printAST } from "@formatjs/icu-messageformat-parser/printer.js";

/**
 * The en-XA pseudo-locale: every letter accented and each message padded by ~40%, with placeholders,
 * plurals and rich-text tags left intact. Text that still reads as plain English on screen is hard-coded.
 */
const ACCENTS: Record<string, string> = {
  a: "á", b: "ƀ", c: "ç", d: "ð", e: "é", f: "ƒ", g: "ĝ", h: "ĥ", i: "î", j: "ĵ", k: "ķ", l: "ļ", m: "ɱ",
  n: "ñ", o: "ö", p: "þ", q: "ǫ", r: "ŕ", s: "š", t: "ţ", u: "û", v: "ṽ", w: "ŵ", x: "ẋ", y: "ý", z: "ž",
  A: "Á", B: "Ɓ", C: "Ç", D: "Ð", E: "É", F: "Ƒ", G: "Ĝ", H: "Ĥ", I: "Î", J: "Ĵ", K: "Ķ", L: "Ļ", M: "Ṁ",
  N: "Ñ", O: "Ö", P: "Þ", Q: "Ǫ", R: "Ŕ", S: "Š", T: "Ţ", U: "Û", V: "Ṽ", W: "Ŵ", X: "Ẋ", Y: "Ý", Z: "Ž",
};
const PAD = "~·~·~·~·~·~·~·~·~·~·~·~·~·~·~·~·~·~·~·~·";

function accent(text: string) {
  return text.replace(/[a-zA-Z]/g, (ch) => ACCENTS[ch] ?? ch);
}

function letters(ast: MessageFormatElement[]): number {
  let n = 0;
  for (const el of ast) {
    if (el.type === TYPE.literal) n += el.value.length;
    else if (el.type === TYPE.tag) n += letters(el.children);
  }
  return n;
}

function walk(ast: MessageFormatElement[]): MessageFormatElement[] {
  return ast.map((el) => {
    if (el.type === TYPE.literal) return { ...el, value: accent(el.value) };
    if (el.type === TYPE.tag) return { ...el, children: walk(el.children) };
    if (el.type === TYPE.plural || el.type === TYPE.select) {
      const options = Object.fromEntries(Object.entries(el.options).map(([k, v]) => [k, { ...v, value: walk(v.value) }]));
      return { ...el, options };
    }
    return el;
  });
}

/** One message in pseudo form; a message that doesn't parse comes back accented as plain text. */
export function pseudoMessage(message: string): string {
  if (!message) return message;
  try {
    const ast = parse(message, { ignoreTag: false, requiresOtherClause: false });
    const out = printAST(walk(ast));
    const pad = Math.max(1, Math.round(letters(ast) * 0.4));
    return `[${out} ${PAD.slice(0, pad)}]`;
  } catch {
    return `[${accent(message)}]`;
  }
}

type Tree = { [key: string]: string | Tree };

/** The whole English catalog in pseudo form. */
export function pseudoMessages(tree: Tree): Tree {
  const out: Tree = {};
  for (const [k, v] of Object.entries(tree)) out[k] = typeof v === "string" ? pseudoMessage(v) : pseudoMessages(v);
  return out;
}
