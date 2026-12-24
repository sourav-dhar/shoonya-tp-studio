import fs from "fs";
import path from "path";

// The OCR language picker is a hard-coded <select multiple> in each of the four
// annotation screens. These screens are too large to mount in a unit test, so
// the test reads the source and checks the options (value = what the backend
// stores, text = what the annotator sees).
const SCREENS = ["LSF.jsx", "ReviewLSF.jsx", "SuperCheckerLSF.jsx", "AllTaskLSF.jsx"];

const DIALECT_OPTIONS = [
  ["Khas Bangla", "Khas Bangla (Agartala)"],
  ["Sylheti", "Sylheti"],
  ["Noakhali", "Noakhali (Noakhailla)"],
  ["Chittagonian", "Chittagonian"],
  ["Cumilla", "Cumilla"],
];

const optionsOf = (file) => {
  const source = fs.readFileSync(path.join(__dirname, file), "utf8");
  return [...source.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map(
    (m) => [m[1], m[2]]
  );
};

describe.each(SCREENS)("%s language picker", (file) => {
  const options = optionsOf(file);

  it.each(DIALECT_OPTIONS)("offers %s labelled %s exactly once", (value, text) => {
    expect(options.filter(([v, t]) => v === value && t === text)).toHaveLength(1);
    expect(options.filter(([v]) => v === value)).toHaveLength(1);
  });

  it("keeps the dialects next to the other Tripura languages", () => {
    const values = options.map(([v]) => v);
    expect(values.indexOf("Khas Bangla")).toBe(values.indexOf("Uchai") + 1);
    expect(values.indexOf("Cumilla")).toBe(values.indexOf("Khas Bangla") + 4);
  });

  it.each(["Mymensingh", "Dhakaiya"])("no longer offers %s", (name) => {
    expect(options.map(([v]) => v)).not.toContain(name);
  });

  it("keeps an option for a retired language that the task already holds", () => {
    const source = fs.readFileSync(path.join(__dirname, file), "utf8");
    const picker = source.match(/<select multiple[\s\S]*?<\/select>/);
    expect(picker[0]).toContain("<RetiredLanguageOptions selected={selectedL} />");
  });

  it("still offers the languages that were already there", () => {
    const values = options.map(([v]) => v);
    for (const name of ["English", "Bengali", "Kokborok", "Halam", "Uchai", "Dogri"]) {
      expect(values).toContain(name);
    }
  });
});
