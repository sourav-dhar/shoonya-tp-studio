// Static data for the landing page. Real figures only: Kokborok is the one
// language with datasets; every other language and every Bengali dialect is
// listed with none yet.
// Native names below must be verified by native speakers (see FORK_NOTES.md).

const KOKBOROK_DATASETS = [
  { label: "Question-answer items", count: 2514 },
  { label: "English–Kokborok word pairs", count: 4210 },
];

export const LANGUAGES = [
  {
    code: "trp",
    name: "Kokborok",
    nativeName: "ককবরক",
    nativeScript: "bengali",
    datasets: KOKBOROK_DATASETS,
  },
  {
    code: "ccp",
    name: "Chakma",
    nativeName: "𑄌𑄋𑄴𑄟𑄳𑄦",
    nativeScript: "chakma",
    datasets: [],
  },
  { code: "rmz", name: "Mog", datasets: [] },
  { code: "lus", name: "Mizo", datasets: [] },
  { code: "grt", name: "Garo", datasets: [] },
  { code: "mni", name: "Manipuri", datasets: [] },
  {
    code: "bpy",
    name: "Bishnupriya",
    nativeName: "বিষ্ণুপ্রিয়া",
    nativeScript: "bengali",
    datasets: [],
  },
  { code: "x-halam", name: "Halam", datasets: [] },
  { code: "x-reang", name: "Reang", datasets: [] },
  { code: "x-jamatia", name: "Jamatia", datasets: [] },
  { code: "x-noatia", name: "Noatia", datasets: [] },
  { code: "x-darlong", name: "Darlong", datasets: [] },
  { code: "x-kuki", name: "Kuki", datasets: [] },
  { code: "x-orang", name: "Orang", datasets: [] },
  { code: "x-uchai", name: "Uchai", datasets: [] },
];

// Bengali dialects, written in Bengali script, with datasets to be converted
// from standard written Bengali. A group of their own, never mixed into
// LANGUAGES. Codes match src/utils/LanguageCode.js. No native-script names:
// none has been verified by a speaker.
export const DIALECTS = [
  ["bn-x-agartala", "Khas Bangla"],
  ["syl", "Sylheti"],
  ["oak", "Noakhali"],
  ["ctg", "Chittagonian"],
  ["bn-x-cumilla", "Cumilla"],
].map(([code, name]) => ({
  code,
  name,
  kind: "dialect",
  datasets: [],
  // Shown in the marker colour and open on arrival, as Kokborok is among the languages (the owner's choice; it has
  // no data yet, and its detail says so).
  ...(code === "bn-x-agartala" && { featured: true }),
}));

export const totalItems = (language) =>
  language.datasets.reduce((sum, dataset) => sum + dataset.count, 0);

export const isFilled = (language) =>
  language.datasets.some((dataset) => dataset.count > 0);

// Wording for a language with no data. It is an invitation and it is honest:
// nothing has been annotated yet, so the first annotators set the pace.
export const OPEN_STATUS = "Waiting for its first annotators";
export const OPEN_CHIP = "Be the first";
