// Hindi (Devanagari) engine: a small typed-phonetic table, written for this application.
//
// What is typed is what is written; nothing is guessed from a dictionary:
//  - "a" after a consonant is the inherent vowel and shows nothing; a single "a" that ends a word is आ's sign (ा),
//    because a written word never needs an inherent vowel typed at its end ("mera" -> मेरा);
//  - two consonants in a row join ("namaste" -> नमस्ते), so an unwritten "a" in the middle of a word is typed
//    ("karanaa" -> करना);
//  - "n" or "m" before a consonant of its own group is written as the dot above ("hindI" -> हिंदी).

// [roman, letter on its own, sign after a consonant]
const VOWELS = [
  ["RRi", "ऋ", "ृ"],
  ["aa", "आ", "ा"],
  ["ai", "ऐ", "ै"],
  ["au", "औ", "ौ"],
  ["ii", "ई", "ी"],
  ["ee", "ई", "ी"],
  ["uu", "ऊ", "ू"],
  ["oo", "ऊ", "ू"],
  ["a", "अ", ""],
  ["A", "आ", "ा"],
  ["i", "इ", "ि"],
  ["I", "ई", "ी"],
  ["u", "उ", "ु"],
  ["U", "ऊ", "ू"],
  ["e", "ए", "े"],
  ["E", "ऍ", "ॅ"],
  ["o", "ओ", "ो"],
  ["O", "ऑ", "ॉ"],
];

const NUKTA = "\u093C";
const CONSONANTS = [
  ["ksh", "क्ष"], ["kSh", "क्ष"], ["chh", "छ"], ["shh", "ष"],
  ["kh", "ख"], ["gh", "घ"], ["ch", "च"], ["Ch", "छ"], ["jh", "झ"], ["jn", "ज्ञ"], ["Th", "ठ"], ["Dh", "ढ"],
  ["th", "थ"], ["dh", "ध"], ["ph", "फ"], ["bh", "भ"], ["Rh", "ढ" + NUKTA], ["sh", "श"], ["Sh", "ष"],
  ["~N", "ङ"], ["~n", "ञ"],
  ["k", "क"], ["g", "ग"], ["c", "च"], ["j", "ज"], ["J", "ज"], ["T", "ट"], ["D", "ड"], ["N", "ण"],
  ["t", "त"], ["d", "द"], ["n", "न"], ["p", "प"], ["P", "फ"], ["b", "ब"], ["B", "ब"], ["m", "म"],
  ["y", "य"], ["Y", "य"], ["r", "र"], ["R", "ड" + NUKTA], ["l", "ल"], ["L", "ळ"], ["v", "व"], ["V", "व"],
  ["w", "व"], ["W", "व"], ["S", "ष"], ["s", "स"], ["h", "ह"], ["x", "क्ष"],
  ["q", "क" + NUKTA], ["Q", "क" + NUKTA], ["K", "ख" + NUKTA], ["G", "ग" + NUKTA],
  ["z", "ज" + NUKTA], ["Z", "ज" + NUKTA], ["f", "फ" + NUKTA], ["F", "फ" + NUKTA],
];

const SIGNS = [
  ["MM", "ँ"],
  ["M", "ं"],
  ["H", "ः"],
  [".`", "."],
  ["..", ".."],
  [".", "।"],
  ["||", "॥"],
  ["|", "।"],
  ["^", "्"],
  ["`", ""],
];

const table = [
  ...VOWELS.map(([roman, letter, sign]) => ({ roman, kind: "vowel", letter, sign })),
  ...CONSONANTS.map(([roman, letter]) => ({ roman, kind: "consonant", letter })),
  ...SIGNS.map(([roman, letter]) => ({ roman, kind: "sign", letter })),
].sort((a, b) => b.roman.length - a.roman.length);

const tokenAt = (word, at) =>
  table.find(({ roman }) => word.startsWith(roman, at)) ||
  // Capitals without a meaning of their own read as the small letter (a phone may capitalise a first letter).
  table.find(({ roman }) => roman === word[at].toLowerCase());

const tokenize = (word) => {
  const tokens = [];
  let at = 0;
  while (at < word.length) {
    const found = tokenAt(word, at);
    tokens.push(found || { roman: word[at], kind: "sign", letter: word[at] });
    at += found ? found.roman.length : 1;
  }
  return tokens;
};

// The groups whose own nasal is written as the dot above.
const DENTAL_AND_BEFORE = /^[कखगघचछजझटठडढतथदध]/;
const LABIAL = /^[पफबभ]/;
const isHomorganic = (nasal, next) =>
  next?.kind === "consonant" &&
  ((nasal.roman === "n" && DENTAL_AND_BEFORE.test(next.letter)) || (nasal.roman === "m" && LABIAL.test(next.letter)));

const AFTER_CONSONANT = /[\u0915-\u0939\u0958-\u095F\u093C]/;

const convert = (word, previous) => {
  const tokens = tokenize(word);
  let out = "";
  // A vowel that continues a consonant already in the field takes its sign form.
  let afterConsonant = tokens[0]?.kind === "vowel" && AFTER_CONSONANT.test(previous);
  let afterSound = false;
  tokens.forEach((token, i) => {
    const next = tokens[i + 1];
    if (token.kind === "consonant") {
      if (afterSound && isHomorganic(token, next)) {
        out += "ं";
        afterConsonant = false;
        return;
      }
      out += (afterConsonant && out ? "्" : "") + token.letter;
      afterConsonant = true;
      afterSound = true;
    } else if (token.kind === "vowel") {
      // The word-final "a": nothing but punctuation may follow it.
      const final = token.roman === "a" && (!next || next.kind === "sign");
      out += afterConsonant ? (final ? "ा" : token.sign) : token.letter;
      afterConsonant = false;
      afterSound = true;
    } else {
      out += token.letter;
      afterConsonant = false;
    }
  });
  return out;
};

const hindi = {
  candidates: async (word, { previous = "" } = {}) => [convert(word, previous)],
};

export default hindi;
