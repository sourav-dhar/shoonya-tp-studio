// Which recognizer, if any, voice typing uses for a task's target language (a name such as "Sylheti" or a code such
// as "syl", as in utils/LanguageCode.js).
//
// Only the languages Chrome recognizes are listed. The Bengali dialects and Kokborok have none: standard Bengali
// recognition would turn a dialect into the standard language, so nothing is offered for them.
import { languageKey } from "../utils/phonetic/languages";

const RECOGNIZERS = { bengali: "bn-IN", hindi: "hi-IN", english: "en-IN" };

/** The BCP 47 code to recognize `language` with, or null when the browser cannot. */
export const recognizerFor = (language) => RECOGNIZERS[languageKey(language)] ?? null;

/** "Khas Bangla" for "Khas Bangla", "bn-x-agartala" or "khas bangla"; "" when no language is given. */
export const languageName = (language) =>
  languageKey(language).replace(/(^|\s)\S/g, (first) => first.toUpperCase());
