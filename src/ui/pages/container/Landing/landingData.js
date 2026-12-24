// Static data for the landing page. Real figures only: Kokborok is the one
// language with datasets; every other language and every Bengali dialect is
// listed with none yet. No own-script names until a speaker confirms them.

const KOKBOROK_DATASETS = [
  { label: "Question-answer items", count: 2514 },
  { label: "English–Kokborok word pairs", count: 4210 },
];

export const LANGUAGES = [
  {
    code: "trp",
    name: "Kokborok",
    datasets: KOKBOROK_DATASETS,
  },
  { code: "ccp", name: "Chakma", datasets: [] },
  { code: "rmz", name: "Mog", datasets: [] },
  { code: "lus", name: "Mizo", datasets: [] },
  { code: "grt", name: "Garo", datasets: [] },
  { code: "mni", name: "Manipuri", datasets: [] },
  { code: "bpy", name: "Bishnupriya", datasets: [] },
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
// LANGUAGES. Codes match src/utils/LanguageCode.js.
export const DIALECTS = [
  ["bn-x-agartala", "Khas Bangla"],
  ["syl", "Sylheti"],
  ["oak", "Noakhali"],
  ["ctg", "Chittagonian"],
  ["bn-x-cumilla", "Cumilla"],
].map(([code, name]) => ({ code, name }));
