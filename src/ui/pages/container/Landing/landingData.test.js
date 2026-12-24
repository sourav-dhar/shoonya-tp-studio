import { DIALECTS, LANGUAGES } from "./landingData";
import { getJoinContact } from "./joinContact";

const EXPECTED_CODES = [
  "trp",
  "ccp",
  "rmz",
  "lus",
  "grt",
  "mni",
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
  it("lists the 15 fork languages in order starting with Kokborok", () => {
    expect(LANGUAGES).toHaveLength(15);
    expect(LANGUAGES[0].code).toBe("trp");
    expect(LANGUAGES.map((l) => l.code)).toEqual(EXPECTED_CODES);
  });

  it("only Kokborok has datasets, with the real counts", () => {
    expect(LANGUAGES.filter((l) => l.datasets.length).map((l) => l.name)).toEqual(["Kokborok"]);
    expect(LANGUAGES[0].datasets.map((d) => d.count)).toEqual([2514, 4210]);
  });

  it("language codes are unique", () => {
    const codes = LANGUAGES.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe("Bengali dialect data", () => {
  it("lists the five Tripura dialects in order, with the codes the app already uses", () => {
    expect(DIALECTS.map((d) => [d.name, d.code])).toEqual([
      ["Khas Bangla", "bn-x-agartala"],
      ["Sylheti", "syl"],
      ["Noakhali", "oak"],
      ["Chittagonian", "ctg"],
      ["Cumilla", "bn-x-cumilla"],
    ]);
  });

  it("keeps dialects out of the list of languages, with codes unique across both", () => {
    const names = LANGUAGES.map((l) => l.name);
    DIALECTS.forEach((d) => expect(names).not.toContain(d.name));
    const codes = [...LANGUAGES, ...DIALECTS].map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe("getJoinContact", () => {
  it("returns nulls when unset", () => {
    const none = { email: null, href: null, gmailHref: null };
    expect(getJoinContact({})).toEqual(none);
    expect(getJoinContact({ REACT_APP_JOIN_EMAIL: "  " })).toEqual(none);
    expect(getJoinContact({ REACT_APP_JOIN_EMAIL: "" })).toEqual(none);
  });

  it("builds a mailto link", () => {
    expect(getJoinContact({ REACT_APP_JOIN_EMAIL: " team@example.org " })).toEqual({
      email: "team@example.org",
      href: "mailto:team@example.org",
      gmailHref:
        "https://mail.google.com/mail/?view=cm&fs=1&to=team%40example.org",
    });
  });

  it("encodes the address in the Gmail compose URL", () => {
    const { gmailHref } = getJoinContact({
      REACT_APP_JOIN_EMAIL: "team+join&x=1@example.org",
    });
    const url = new URL(gmailHref);
    expect(url.origin + url.pathname).toBe("https://mail.google.com/mail/");
    expect(url.searchParams.get("to")).toBe("team+join&x=1@example.org");
    expect([...url.searchParams.keys()]).toEqual(["view", "fs", "to"]);
    expect(gmailHref).toContain("to=team%2Bjoin%26x%3D1%40example.org");
  });
});
