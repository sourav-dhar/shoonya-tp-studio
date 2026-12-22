// The scripts phonetic typing can write, and where each one's engine comes from.
//
// An engine is anything with one method:
//
//   candidates(word, { previous, k }) -> Promise<string[]>
//
//   word      the Roman keys of one word, as typed ("namaste")
//   previous  the character of the field just before the word ("" at the start)
//   k         how many candidates are wanted
//   returns   up to k spellings in the script, the best first
//
// The engines here are rules and return one candidate. Another engine (a model, say) only has to offer the same method
// and be named in `load`: the fields, the toolbar and the screens stay as they are. Answers may come late: the
// controller applies one only if its word is still unchanged in the focused field.

export const SCRIPTS = {
  bengali: {
    label: "Bengali",
    // Letters and digits, and the marks the Avro rules read: ` : ^ . ,
    // Not "$" (Avro's taka sign): the transcription screen opens its tags on "$$$", and LaTeX is written with it.
    isWordChar: (ch) => /^[A-Za-z0-9`:^.,]$/.test(ch),
    load: () => import("./bengali").then((module) => module.default),
  },
  devanagari: {
    label: "Hindi (Devanagari)",
    // Digits stay as typed in Devanagari, and so does "|" (a choice between two readings is written {a | b}).
    isWordChar: (ch) => /^[A-Za-z`^~.]$/.test(ch),
    load: () => import("./hindi").then((module) => module.default),
  },
};
