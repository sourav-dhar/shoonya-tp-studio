import { languageName, recognizerFor } from "./language";

describe("recognizerFor", () => {
  it.each([
    ["Bengali", "bn-IN"],
    ["bn", "bn-IN"],
    ["Hindi", "hi-IN"],
    ["hi", "hi-IN"],
    ["English", "en-IN"],
    ["en", "en-IN"],
  ])("%s is recognized as %s", (language, lang) => {
    expect(recognizerFor(language)).toBe(lang);
  });

  // The browser has no recognizer for the Bengali dialects or for Kokborok, and standard Bengali recognition would
  // turn a dialect into the standard language: none is offered.
  it.each(["Khas Bangla", "bn-x-agartala", "Sylheti", "Noakhali", "Chittagonian", "Cumilla", "Kokborok", "trp", "Chakma", "Assamese", "", undefined, null])(
    "%s has no recognizer",
    (language) => {
      expect(recognizerFor(language)).toBeNull();
    }
  );
});

describe("languageName", () => {
  it("writes a code or a name the way people read it", () => {
    expect(languageName("bn")).toBe("Bengali");
    expect(languageName("Khas Bangla")).toBe("Khas Bangla");
    expect(languageName("bn-x-agartala")).toBe("Khas Bangla");
    expect(languageName("trp")).toBe("Kokborok");
    expect(languageName("")).toBe("");
    expect(languageName(undefined)).toBe("");
  });
});
