// Escapes a value so it is safe inside an XML attribute (double or single quoted) or in element text.
// The Label Studio config is parsed as XML, so every value taken from task data (dataset columns,
// speaker names, translated sentences written by other annotators) must go through this before it is
// placed into a config string. Otherwise a value such as  x" /><HyperText ... />  closes the attribute and
// injects elements of its own (stored XSS).
//
// - & < > " ' become entities.
// - Tab, newline and carriage return (CRLF counts once) become one space each. Inside an attribute an XML
//   parser always turned raw ones into spaces; doing it here keeps the config identical to what Label Studio
//   saw before the escaping existed.
// - Characters that XML 1.0 forbids (most control characters, lone surrogates, U+FFFE, U+FFFF) are
//   dropped, because a single one makes the whole config unparseable.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
// A surrogate pair is kept, a lone surrogate is dropped (no lookbehind: older Safari cannot parse it).
const SURROGATES = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;
const keepPairs = (match) => (match.length === 2 ? match : "");

const REPLACEMENTS = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

export const escapeXml = (value) =>
  String(value)
    .replace(CONTROL_CHARS, "")
    .replace(SURROGATES, keepPairs)
    .replace(/\r\n|[\t\n\r]/g, " ")
    .replace(/[&<>"']/g, (ch) => REPLACEMENTS[ch]);
