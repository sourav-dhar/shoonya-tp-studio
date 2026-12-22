import bengali from "./bengali";
import hindi from "./hindi";

const first = async (rules, word, context) => (await rules.candidates(word, context))[0];

const table = async (rules, pairs) => {
  const got = [];
  for (const [word] of pairs) got.push([word, await first(rules, word)]);
  return got;
};

describe("the engine interface", () => {
  it.each([
    ["Bengali", bengali, "ami", "আমি"],
    ["Devanagari", hindi, "raam", "राम"],
  ])("%s: a word in, a promise of candidates out, best first", async (_, rules, word, out) => {
    const answer = rules.candidates(word, { previous: "", k: 3 });
    expect(typeof answer.then).toBe("function");
    await expect(answer).resolves.toEqual([out]);
  });
});

describe("Bengali (Avro) rules", () => {
  const WORDS = [
    ["ami", "আমি"],
    ["bangla", "বাংলা"],
    ["bhalO", "ভালো"],
    ["tumi", "তুমি"],
    ["kemon", "কেমন"],
    ["khaita", "খাইতা"],
    ["afnar", "আফনার"],
    ["achoin", "আছইন"],
    ["kRi", "\u0995\u09DC\u09BF"],
    ["ami.", "আমি।"],
    ["2026", "২০২৬"],
    // A full stop between digits is a decimal point, not a dari.
    ["3.5", "৩.৫"],
    ["12.50.", "১২.৫০।"],
    ["OI", "ঐ"],
    ["k,,k", "ক্‌ক"],
  ];

  it("converts words", async () => {
    await expect(table(bengali, WORDS)).resolves.toEqual(WORDS);
  });

  it.each([
    ["ক", "a", "া"],
    ["ক", "i", "ি"],
    ["ক", "o", ""],
    ["া", "i", "ই"],
    ["ক", "e", "ে"],
    ["", "a", "আ"],
    ["\u09BE", "y", "\u09DF"],
  ])("continues from the character before the caret (%s + %s)", async (previous, word, out) => {
    await expect(first(bengali, word, { previous })).resolves.toBe(out);
  });
});

describe("Hindi (Devanagari) rules", () => {
  const WORDS = [
    ["namaste", "नमस्ते"],
    ["raam", "राम"],
    ["kam", "कम"],
    ["ka", "का"],
    ["k", "क"],
    ["mera", "मेरा"],
    ["naam", "नाम"],
    ["hindI", "हिंदी"],
    ["ant", "अंत"],
    ["mumbaI", "मुंबई"],
    ["ammaa", "अम्मा"],
    ["kyaa", "क्या"],
    ["dharm", "धर्म"],
    ["shrI", "श्री"],
    ["kShamaa", "क्षमा"],
    ["kshamaa", "क्षमा"],
    ["jnaan", "ज्ञान"],
    ["nahIM", "नहीं"],
    ["haaMM", "हाँ"],
    ["baRaa", "बड़ा"],
    ["paRhaaI", "पढ़ाई"],
    ["zaruur", "ज़रूर"],
    ["fir", "फ़िर"],
    ["phir", "फिर"],
    ["RRiShi", "ऋषि"],
    ["DOkTar", "डॉक्टर"],
    ["hai.", "है।"],
    ["hai.`", "है."],
  ];

  it("converts words", async () => {
    await expect(table(hindi, WORDS)).resolves.toEqual(WORDS);
  });

  it.each([
    ["क", "i", "ि"],
    ["क", "aa", "ा"],
    ["क", "a", "ा"],
    ["ा", "i", "इ"],
    ["", "a", "अ"],
  ])("continues from the character before the caret (%s + %s)", async (previous, word, out) => {
    await expect(first(hindi, word, { previous })).resolves.toBe(out);
  });
});
