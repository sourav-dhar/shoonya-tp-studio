import LanguageCode from "./LanguageCode";

// Bengali dialects: the stored value is the string the backend saves in every
// `language` field (see LANG_CHOICES in the backend); `label` is that value
// because CreateDatasetAndProject and the transcription panel send/compare it.
const DIALECTS = [
  { code: "bn-x-agartala", label: "Khas Bangla" },
  { code: "syl", label: "Sylheti" },
  { code: "oak", label: "Noakhali" },
  { code: "ctg", label: "Chittagonian" },
  { code: "bn-x-cumilla", label: "Cumilla" },
];

describe("LanguageCode: Bengali dialects", () => {
  it.each(DIALECTS)("lists $label with code $code as active", ({ code, label }) => {
    const entry = LanguageCode.languages.find((l) => l.label === label);
    expect(entry).toEqual({ code, label, active: true });
  });

  it.each(DIALECTS)("$code is a well-formed BCP 47 tag", ({ code }) => {
    // private-use subtags are at most 8 characters, so a longer one throws
    expect(() => new Intl.Locale(code)).not.toThrow();
    expect(new Intl.Locale(code).toString()).toBe(code);
  });

  it("lists each dialect once", () => {
    for (const { label, code } of DIALECTS) {
      expect(LanguageCode.languages.filter((l) => l.label === label)).toHaveLength(1);
      expect(LanguageCode.languages.filter((l) => l.code === code)).toHaveLength(1);
    }
  });

  it("keeps labels no longer than the backend's 15-character language field", () => {
    for (const { label } of DIALECTS) {
      expect(label.length).toBeLessThanOrEqual(15);
    }
  });

  it.each(["Mymensingh", "Dhakaiya"])("no longer lists %s", (name) => {
    expect(LanguageCode.languages.map((l) => l.label)).not.toContain(name);
  });

  it("keeps the Tripura languages that were already there", () => {
    const labels = LanguageCode.languages.map((l) => l.label);
    for (const name of ["Kokborok", "Bengali", "Halam", "Bishnupriya", "Uchai"]) {
      expect(labels).toContain(name);
    }
  });
});
