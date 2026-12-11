/**
 * Local ESLint plugin: `atlas-i18n/no-hardcoded-text` warns about text a person would read that is written in
 * the JSX instead of coming from messages/en.json (see docs/i18n.md): JSX text, and string values of
 * aria-label, placeholder, title and alt. Only a warning: proper names, codes and symbols are fine to keep.
 */
const ATTRIBUTES = new Set(["aria-label", "placeholder", "title", "alt", "aria-description", "aria-placeholder"]);
// Two letters in a row, in any script: "OK" counts, "·", "—", "12", "%" and "×" don't.
const WORDS = /\p{L}{2,}/u;

/** Text that doesn't need a translation: a proper name or symbol from the options, or no words at all. */
function needsTranslation(text, ignore) {
  const t = text.trim();
  if (!t || !WORDS.test(t)) return false;
  return !ignore.some((re) => re.test(t));
}

const noHardcodedText = {
  meta: {
    type: "suggestion",
    docs: { description: "Text a person reads comes from messages/en.json through useTranslations / tr" },
    schema: [{ type: "object", properties: { ignore: { type: "array", items: { type: "string" } } }, additionalProperties: false }],
    messages: {
      text: "Hard-coded text \"{{text}}\": put it in messages/en.json and use t()/tr().",
      attribute: "Hard-coded {{name}} \"{{text}}\": put it in messages/en.json and use t()/tr().",
    },
  },
  create(context) {
    const ignore = (context.options[0]?.ignore ?? []).map((p) => new RegExp(p, "u"));
    const short = (s) => (s.trim().length > 40 ? `${s.trim().slice(0, 40)}…` : s.trim());
    const stringOf = (node) => {
      if (!node) return null;
      if (node.type === "Literal" && typeof node.value === "string") return node.value;
      if (node.type === "JSXExpressionContainer") return stringOf(node.expression);
      if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0]?.value.cooked ?? null;
      return null;
    };
    return {
      JSXText(node) {
        if (needsTranslation(node.value, ignore)) context.report({ node, messageId: "text", data: { text: short(node.value) } });
      },
      JSXAttribute(node) {
        const name = node.name.type === "JSXIdentifier" ? node.name.name : null;
        if (!name || !ATTRIBUTES.has(name)) return;
        const value = stringOf(node.value);
        if (value !== null && needsTranslation(value, ignore)) context.report({ node, messageId: "attribute", data: { name, text: short(value) } });
      },
    };
  },
};

export default { meta: { name: "atlas-i18n" }, rules: { "no-hardcoded-text": noHardcodedText } };
