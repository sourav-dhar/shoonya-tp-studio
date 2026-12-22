// Jobs as GET /hub/imports/<id>/ answers them (backend hub/views.py `job_data`, contract version 2).

export const SHA = "0123456789abcdef0123456789abcdef01234567";

export const jobOf = (over = {}) => ({
  id: 11,
  kind: "inspect",
  state: "queued",
  dataset_instance_id: 7,
  repo_id: "HuggingFaceFW/fineweb-2",
  revision: "",
  revision_sha: "",
  config: "",
  split: "",
  mapping: {},
  options: {},
  progress: {},
  source_license: "",
  gated: false,
  error_message: "",
  created_by: 1,
  created_at: "2026-12-22T10:00:00Z",
  finished_at: null,
  inspect: null,
  preview: null,
  ...over,
});

export const inspectOf = (over = {}) => ({
  revision_sha: SHA,
  private: false,
  gated: false,
  license: "odc-by",
  viewer: true,
  splits: [
    { config: "ben_Beng", split: "train", num_rows: 1200000, partial: true, estimated_num_rows: 15244820 },
    { config: "ben_Beng", split: "test", num_rows: null },
    { config: "trp_Latn", split: "train", num_rows: 226 },
  ],
  ...over,
});

export const checked = (over = {}) =>
  jobOf({ state: "done", revision_sha: SHA, source_license: "odc-by", inspect: inspectOf(), ...over });

// Column names and cells a stranger chose: HTML, a script link, bidirectional overrides and `__proto__`.
export const HOSTILE_COLUMNS = [
  { name: "text", type: "string" },
  { name: "__proto__", type: "string" },
  { name: "constructor", type: "string" },
  { name: "<img src=x onerror=window.__pwned=1>", type: "<script>window.__pwned=1</script>" },
  { name: "‮gnp.exe", type: "int64" },
];

// Written as JSON text so that `__proto__` is an ordinary key, as it is in an HTTP answer.
export const HOSTILE_ROWS = JSON.parse(
  JSON.stringify([
    {
      text: "<img src=x onerror=window.__pwned=1> <a href=javascript:window.__pwned=1>click</a> <script>window.__pwned=1</script>",
      constructor: "https://example.invalid/never/a/link",
      "<img src=x onerror=window.__pwned=1>": null,
      "‮gnp.exe": 42,
    },
    { text: "বাংলা ‮abc", "<img src=x onerror=window.__pwned=1>": "", "‮gnp.exe": false },
  ]).replace('[{"text":', '[{"__proto__":"a value named proto","text":')
);

export const previewed = (over = {}) =>
  jobOf({
    id: 12,
    kind: "preview",
    state: "done",
    revision_sha: SHA,
    config: "trp_Latn",
    split: "train",
    preview: { columns: HOSTILE_COLUMNS, rows: HOSTILE_ROWS },
    ...over,
  });

// A preview a person would really map: scalar columns, a list, a label and a column called `__proto__`.
export const MAPPABLE_COLUMNS = [
  { name: "url", type: "string" },
  { name: "text", type: "string" },
  { name: "language_score", type: "float64" },
  { name: "tags", type: "list" },
  { name: "Top Label", type: "class_label" },
  { name: "__proto__", type: "string" },
];

export const MAPPABLE_ROWS = JSON.parse(
  '[{"url":"https://example.invalid/a","text":"বাংলা লেখা এক","language_score":0.97,"tags":"[1,2]",' +
    '"Top Label":"news","__proto__":"p"},{"url":"https://example.invalid/b","text":"two","language_score":0.5,' +
    '"tags":"[]","Top Label":null,"__proto__":"q"}]'
);

export const mappable = (over = {}) => previewed({ preview: { columns: MAPPABLE_COLUMNS, rows: MAPPABLE_ROWS }, ...over });

export const LANGUAGES = [
  ["English", "English"],
  ["Bengali", "Bengali"],
  ["Kokborok", "Kokborok"],
];

export const imported = (over = {}) =>
  jobOf({ id: 13, kind: "import", revision_sha: SHA, config: "trp_Latn", split: "train", ...over });

// As `progress_json` of a finished import (backend hub/import_tasks.py).
export const PROGRESS = {
  requested: 1000,
  found: 900,
  fetched: 900,
  accepted: 500,
  filtered: 120,
  already_imported: 40,
  duplicates_exact: 3,
  duplicates_near: 2,
  errors: 1,
  cut_long: 4,
  replaced_characters: 6,
};
