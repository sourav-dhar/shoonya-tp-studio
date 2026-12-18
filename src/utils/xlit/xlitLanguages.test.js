import languageCodes from "../LanguageCode";
import {
  XLIT_API_LANGUAGES,
  XLIT_LANGUAGE_MAP,
  XLIT_PICKER_EXTRAS,
  getXlitLang,
} from "./xlitLanguages";

// The 21 languages the AI4Bharat transliteration service documents (indic-transliterate README, section 6.2).
const API_21 = [
  "as", "bn", "brx", "gom", "gu", "hi", "kn", "ks", "mai", "ml", "mni",
  "mr", "ne", "or", "pa", "sa", "sd", "si", "ta", "te", "ur",
];

describe("languages the transliteration service supports", () => {
  it("are exactly the 21 documented ones", () => {
    expect([...XLIT_API_LANGUAGES].sort()).toEqual([...API_21].sort());
  });

  it.each(API_21)("%s keeps working and is sent as itself", (code) => {
    expect(getXlitLang(code)).toBe(code);
  });

  it("includes Manipuri (Meetei Mayek), which the service supports", () => {
    expect(getXlitLang("mni")).toBe("mni");
  });
});

describe("Tripura languages", () => {
  it.each(["trp", "bpy", "x-reang", "x-jamatia", "x-noatia", "x-uchai", "x-halam", "x-orang"])(
    "%s is written in Bengali script and uses Bengali suggestions",
    (code) => {
      expect(getXlitLang(code)).toBe("bn");
    }
  );

  it.each([
    ["ccp", "Chakma: its own script, which the service does not support"],
    ["rmz", "Mog / Marma: Burmese script, not supported"],
    ["lus", "Mizo: Latin script"],
    ["grt", "Garo: Latin script"],
    ["x-darlong", "Darlong: Latin script"],
    ["x-kuki", "Kuki: Latin script"],
    ["en", "English needs no transliteration"],
  ])("%s gets no suggestions (%s)", (code) => {
    expect(getXlitLang(code)).toBeNull();
  });
});

describe("getXlitLang input handling", () => {
  it("accepts the language label the project API returns", () => {
    expect(getXlitLang("Hindi")).toBe("hi");
    expect(getXlitLang("Bengali")).toBe("bn");
    expect(getXlitLang("Kokborok")).toBe("bn");
    expect(getXlitLang("Bishnupriya")).toBe("bn");
    expect(getXlitLang("Chakma")).toBeNull();
    expect(getXlitLang("Mizo")).toBeNull();
  });

  it("ignores case and surrounding spaces", () => {
    expect(getXlitLang(" HI ")).toBe("hi");
    expect(getXlitLang("kokborok")).toBe("bn");
  });

  it("accepts the service's own names for its languages", () => {
    expect(getXlitLang("Bangla")).toBe("bn");
    expect(getXlitLang("Oriya")).toBe("or");
    expect(getXlitLang("Panjabi")).toBe("pa");
    expect(getXlitLang("Boro")).toBe("brx");
  });

  it("returns null for anything it does not know, so no request is made", () => {
    for (const value of [undefined, null, "", "  ", "xx", "klingon", [], ["hi"], {}, 5, true]) {
      expect(getXlitLang(value)).toBeNull();
    }
  });
});

describe("the mapping table", () => {
  it("decides every language the app offers", () => {
    const appCodes = [...new Set(languageCodes.languages.map((language) => language.code))];
    const undecided = appCodes.filter((code) => !(code in XLIT_LANGUAGE_MAP));
    expect(undecided).toEqual([]);
  });

  it("only ever sends a language the service supports", () => {
    for (const target of Object.values(XLIT_LANGUAGE_MAP)) {
      if (target !== null) expect(XLIT_API_LANGUAGES).toContain(target);
    }
  });

  it("is frozen, so nothing changes it at runtime", () => {
    expect(Object.isFrozen(XLIT_LANGUAGE_MAP)).toBe(true);
  });
});

describe("the standalone page's language picker", () => {
  it("offers exactly the Tripura languages that get suggestions, each resolving to Bengali", () => {
    const codes = XLIT_PICKER_EXTRAS.map((entry) => entry.LangCode).sort();
    expect(codes).toEqual(["bpy", "trp", "x-halam", "x-jamatia", "x-noatia", "x-orang", "x-reang", "x-uchai"]);
    XLIT_PICKER_EXTRAS.forEach((entry) => expect(getXlitLang(entry.LangCode)).toBe("bn"));
    expect(XLIT_PICKER_EXTRAS.find((entry) => entry.LangCode === "trp").DisplayName).toBe("Kokborok (Bengali script)");
  });
});
