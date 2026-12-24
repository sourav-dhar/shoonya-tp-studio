// Which script, if any, the phonetic typing offers for a target language (a label such as "Sylheti" or a code such as
// "syl", as in utils/LanguageCode.js), and whether it starts on.
//
//  - on by default: the language is written in a script there are rules for;
//  - offered, off:  the script is not certain (waiting for native speakers) or the rules lack some of its letters;
//  - not available: written in the Roman script, or in a script without rules. Nothing is ever converted there.
import LanguageCode from "../LanguageCode";

const BENGALI = [
  "bengali", "khas bangla", "sylheti", "noakhali", "chittagonian", "cumilla",
  // no longer offered, kept so that projects that already have one keep the typing on
  "mymensingh", "dhakaiya",
  "bishnupriya",
];
const DEVANAGARI = [
  "hindi", "marathi", "nepali", "maithili", "bodo", "dogri", "sanskrit", "goan konkani", "konkani",
];
const NOT_AVAILABLE = [
  "english", "kokborok", "mizo", "garo", "darlong", "kuki", "chakma", "mog", "tamil", "telugu", "kannada", "gujarati",
  "punjabi", "malayalam", "odia", "sinhala", "urdu", "santali",
];
// Offered but off: what the script list starts at. Assamese has ৰ and ৱ, which the Bengali rules do not produce; the
// others are waiting for a native speaker (they are Kokborok dialects and small languages with no settled script).
const OPT_IN = {
  assamese: "bengali",
  manipuri: "bengali",
  halam: "bengali",
  orang: "bengali",
  reang: "bengali",
  jamatia: "bengali",
  noatia: "bengali",
  uchai: "bengali",
  kashmiri: "devanagari",
  sindhi: "devanagari",
};

const EXTRA_LABELS = { bangla: "bengali", oriya: "odia", panjabi: "punjabi", boro: "bodo", marma: "mog" };

const labelByCode = new Map();
// The first label of a code wins ("gom" is both Goan Konkani and Konkani).
LanguageCode.languages.forEach(({ code, label }) => {
  if (!labelByCode.has(code)) labelByCode.set(code, label.toLowerCase());
});

/** The key a preference is remembered under: the language's label in lower case, "" when unknown. */
export function languageKey(language) {
  if (typeof language !== "string") return "";
  const key = language.trim().toLowerCase();
  return labelByCode.get(key) || EXTRA_LABELS[key] || key;
}

/** @returns {{ script: "bengali"|"devanagari"|null, available: boolean, onByDefault: boolean }} */
export function scriptFor(language) {
  const key = languageKey(language);
  if (BENGALI.includes(key)) return { script: "bengali", available: true, onByDefault: true };
  if (DEVANAGARI.includes(key)) return { script: "devanagari", available: true, onByDefault: true };
  if (NOT_AVAILABLE.includes(key)) return { script: null, available: false, onByDefault: false };
  return { script: OPT_IN[key] || "bengali", available: true, onByDefault: false };
}
