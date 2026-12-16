import { LANGUAGES, isFilled, totalItems } from "./landingData";
import { getJoinContact } from "./joinContact";

const EXPECTED_CODES = [
  "trp",
  "ccp",
  "rmz",
  "lus",
  "grt",
  "bpy",
  "x-halam",
  "x-reang",
  "x-jamatia",
  "x-noatia",
  "x-darlong",
  "x-kuki",
  "x-orang",
  "x-uchai",
];

describe("landing data", () => {
  it("lists the 14 fork languages in order starting with Kokborok", () => {
    expect(LANGUAGES).toHaveLength(14);
    expect(LANGUAGES[0].code).toBe("trp");
    expect(LANGUAGES.map((l) => l.code)).toEqual(EXPECTED_CODES);
  });

  it("only Kokborok is filled", () => {
    expect(LANGUAGES.filter(isFilled).map((l) => l.name)).toEqual(["Kokborok"]);
  });

  it("Kokborok totals 6724 items from the real counts", () => {
    const kokborok = LANGUAGES.find((l) => l.code === "trp");
    expect(totalItems(kokborok)).toBe(6724);
    const counts = kokborok.datasets.map((d) => d.count);
    expect(counts).toContain(2514);
    expect(counts).toContain(4210);
  });

  it("language codes are unique", () => {
    const codes = LANGUAGES.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("only Kokborok, Chakma and Bishnupriya carry a native name", () => {
    const withNative = LANGUAGES.filter((l) => l.nativeName).map((l) => [
      l.name,
      l.nativeScript,
    ]);
    expect(withNative).toEqual([
      ["Kokborok", "bengali"],
      ["Chakma", "chakma"],
      ["Bishnupriya", "bengali"],
    ]);
  });
});

describe("getJoinContact", () => {
  it("returns nulls when unset", () => {
    expect(getJoinContact({})).toEqual({ email: null, href: null });
    expect(getJoinContact({ REACT_APP_JOIN_EMAIL: "  " })).toEqual({
      email: null,
      href: null,
    });
    expect(getJoinContact({ REACT_APP_JOIN_EMAIL: "" })).toEqual({
      email: null,
      href: null,
    });
  });

  it("builds a mailto link", () => {
    expect(getJoinContact({ REACT_APP_JOIN_EMAIL: " team@example.org " })).toEqual({
      email: "team@example.org",
      href: "mailto:team@example.org",
    });
  });
});
