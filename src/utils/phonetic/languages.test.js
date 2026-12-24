import LanguageCode from "../LanguageCode";
import { scriptFor } from "./languages";

const BENGALI = [
  "Bengali", "Khas Bangla", "Sylheti", "Noakhali", "Chittagonian", "Cumilla",
  "Bishnupriya",
];
const DEVANAGARI = ["Hindi", "Marathi", "Nepali", "Maithili", "Bodo", "Dogri", "Sanskrit", "Konkani", "Goan Konkani"];
// Written in the Roman script, or in a script there are no rules for: nothing is ever converted.
const NEVER = [
  "English", "Kokborok", "Mizo", "Garo", "Darlong", "Kuki", "Chakma", "Mog", "Tamil", "Telugu", "Kannada", "Gujarati",
  "Punjabi", "Malayalam", "Odia", "Sinhala", "Urdu", "Santali",
];

describe("scriptFor", () => {
  it.each(BENGALI)("%s: Bengali, on by default", (language) => {
    expect(scriptFor(language)).toEqual({ script: "bengali", available: true, onByDefault: true });
  });

  it.each(DEVANAGARI)("%s: Devanagari, on by default", (language) => {
    expect(scriptFor(language)).toEqual({ script: "devanagari", available: true, onByDefault: true });
  });

  it.each(NEVER)("%s: not available", (language) => {
    expect(scriptFor(language).available).toBe(false);
  });

  it.each(["Assamese", "Manipuri", "Halam", "Reang", "Jamatia", "Noatia", "Uchai", "Orang", "Kashmiri", "Sindhi"])(
    "%s: offered, but off until the annotator turns it on (script not certain)",
    (language) => {
      expect(scriptFor(language)).toMatchObject({ available: true, onByDefault: false });
    },
  );

  it("takes a language code as well as a label", () => {
    expect(scriptFor("syl")).toEqual(scriptFor("Sylheti"));
    expect(scriptFor("trp")).toEqual(scriptFor("Kokborok"));
  });

  // no longer offered: a project that already has one keeps the typing, but the annotator turns it on
  it.each(["Mymensingh", "Dhakaiya"])("%s: no longer in the typing map", (language) => {
    expect(scriptFor(language)).toEqual({ script: "bengali", available: true, onByDefault: false });
  });

  it.each([undefined, null, "", "Klingon", 7])("%p: offered off", (language) => {
    expect(scriptFor(language)).toMatchObject({ available: true, onByDefault: false });
  });

  it("has decided about every language of the app", () => {
    const listed = new Set([...BENGALI, ...DEVANAGARI, ...NEVER]);
    const optIn = LanguageCode.languages.filter(({ label }) => !listed.has(label)).map(({ label }) => label);
    optIn.forEach((label) => expect(scriptFor(label).onByDefault).toBe(false));
  });
});
