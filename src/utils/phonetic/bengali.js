// Bengali engine: the Avro phonetic rules (jsAvroPhonetic, MPL 1.1, vendored in ./avro).
import avro from "./avro/avro-lib";

const CONSONANT = /[\u0995-\u09B9\u09BC\u09DC\u09DD\u09DF\u09F0\u09F1]/;
const LETTER = /[\u0981-\u09E3\u09F0\u09F1]/;

// The rules read a whole word. A word that continues one already in the field (the caret was put there, or a space was
// deleted) is parsed behind a stand-in for what precedes it, so that "i" after ক becomes the sign ি and not ই.
const standIn = (previous) => {
  if (CONSONANT.test(previous)) return "k";
  return LETTER.test(previous) ? "ka" : "";
};

const parse = (word, previous) => {
  const prefix = standIn(previous);
  const before = avro.parse(prefix);
  const whole = avro.parse(prefix + word);
  return whole.startsWith(before) ? whole.slice(before.length) : avro.parse(word);
};

// The rules turn every full stop into a dari; between two digits it is a decimal point.
const convert = (word, previous) =>
  word
    // (No look-behind: older phone browsers cannot read it.)
    .replace(/([0-9])\.(?=[0-9])/g, "$1\n")
    .split("\n")
    .map((part, i) => parse(part, i === 0 ? previous : ""))
    .join(".");

const bengali = {
  candidates: async (word, { previous = "" } = {}) => [convert(word, previous)],
};

export default bengali;
