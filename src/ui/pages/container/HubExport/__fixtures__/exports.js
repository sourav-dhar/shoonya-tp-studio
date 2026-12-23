// What the export routes answer (backend `hub/export_views.py`: `job_data`, `exclusion_data`; `export_bundle.preview`
// and the build's report). Synthetic data only.

export const STATEMENT =
  "The people whose answers are in this export agreed to it, and everyone who said no is on the exclusion list.";

export const LICENSES = ["cc-by-4.0", "cc-by-sa-4.0", "cc-by-nc-4.0", "cc-by-nc-sa-4.0"];

export const COVERS =
  "This licence covers the labels and the written answers only. It gives no rights over the source texts: each source keeps its own terms.";

export const PUBLISH_STATEMENT = {
  text_version: 1,
  text:
    "I have read the dataset card and the report of what was removed as personal data. The people whose answers are " +
    "in this version agreed to it being shared this way, and I have the right to publish it under this licence. What " +
    "others have downloaded cannot be taken back.",
};

export const licensingOf = (over = {}) => ({
  choices: LICENSES,
  default: "cc-by-4.0",
  visibility: ["private", "gated", "public"],
  community_written: false,
  reasons: [],
  covers: COVERS,
  ...over,
});

export const PRIVATE_ONLY = licensingOf({
  choices: [],
  default: null,
  visibility: ["private"],
  reasons: ["12 rows are not from Hugging Face and their licence is not known: private only. If your community wrote these texts, say so."],
});

export const COMMUNITY = licensingOf({
  choices: ["cc-by-nc-4.0"],
  default: "cc-by-nc-4.0",
  visibility: ["private", "gated"],
  community_written: true,
  reasons: ["Texts written by the community go out gated at most, under CC-BY-NC-4.0, until the contributors agree to more."],
});

export const optionsOf = (over = {}) => ({
  project_id: 9,
  fields: [
    { name: "text", title: "Sentence" },
    { name: "note", title: "Collector's note" },
  ],
  finished_tasks: 42,
  excluded_people: 1,
  own_texts: 0,
  sources: [{ repo_id: "HuggingFaceFW/fineweb-2", license: "odc-by", records: 42 }],
  licensing: licensingOf(),
  namespaces: ["tripura-data"],
  repositories: [],
  consent: { statement_version: 1, statement: STATEMENT },
  ...over,
});

export const reportOf = (over = {}) => ({
  rows: 40,
  left_out: { without_final_answer: 3, withdrawn: 1, without_record: 0, excluded: 2, restricted_source: 0 },
  contacts: { email: 2, phone: 1 },
  marks_dropped: 0,
  corrections_dropped: 0,
  warnings: [],
  form_text: [
    { where: "title", text: "Keep or drop" },
    { where: "instructions", text: "Read the sentence, then decide.\n<script>window.__pwned=1</script>" },
    { where: "fields.text.title", text: "Sentence" },
    { where: "questions.keep.title", text: "Keep it? [a link](https://example.invalid/)" },
    { where: "questions.keep.options.keep.label", text: "রাখুন" },
  ],
  left_out_fields: [],
  licensing: { ...licensingOf(), license: "cc-by-4.0", card: { license: "cc-by-4.0", community_texts: false } },
  ...over,
});

export const manifestOf = (over = {}) => ({
  format: 1,
  rows: 40,
  files: { "rows.jsonl": { sha256: "a".repeat(64), bytes: 20480 }, "schema.json": { sha256: "b".repeat(64), bytes: 900 } },
  contact_removal: { on: true, emails: 2, phones: 1, cannot_catch: ["a person's name, a postal address"] },
  credits: [],
  ...over,
});

export const optionsSent = (over = {}) => ({
  annotator_codes: false,
  remove_contacts: true,
  leave_out_guidance: false,
  community_texts: false,
  leave_out_fields: [],
  credit_names: [],
  license: "cc-by-4.0",
  ...over,
});

export const jobOf = (over = {}) => ({
  id: 5,
  state: "queued",
  project_id: 9,
  repo_id: "tripura-data/keep-or-drop",
  options: optionsSent(),
  consent: {
    statement_version: 1,
    statement: STATEMENT,
    confirmed_by_id: 1,
    confirmed_by: "Asha Debbarma",
    confirmed_at: "2026-12-23T08:00:00Z",
  },
  created_by: 1,
  created_at: "2026-12-23T08:00:00Z",
  finished_at: null,
  error_message: "",
  files_until: null,
  report: null,
  manifest: null,
  changes_since_published: null,
  stale: [],
  has_private_copy: false,
  tag: null,
  commit_sha: null,
  pushed_at: null,
  version: null,
  repository_visibility: "private",
  publications: [],
  scrub_acknowledged: false,
  publish: { statement: PUBLISH_STATEMENT, license: null, visibility_choices: [], blockers: [] },
  ...over,
});

export const builtOf = (over = {}) =>
  jobOf({
    state: "built",
    finished_at: "2026-12-23T08:01:00Z",
    files_until: "2099-01-01T08:01:00Z",
    report: reportOf(),
    manifest: manifestOf(),
    has_private_copy: true,
    ...over,
  });

export const pushedOf = (over = {}) =>
  builtOf({
    state: "pushed",
    version: 1,
    tag: "shoonya-export-1",
    commit_sha: "0123456789abcdef0123456789abcdef01234567",
    pushed_at: "2026-12-23T09:00:00Z",
    files_until: null,
    publish: {
      statement: PUBLISH_STATEMENT,
      license: "cc-by-4.0",
      visibility_choices: ["gated", "public"],
      blockers: [],
    },
    ...over,
  });

export const publicationOf = (over = {}) => ({
  id: 1,
  visibility: "gated",
  license: "cc-by-4.0",
  state: "pending",
  statement_version: 1,
  requested_by_id: 1,
  requested_by: "Asha Debbarma",
  requested_at: "2026-12-23T09:10:00Z",
  finished_at: null,
  error_message: "",
  may_be_public: false,
  ...over,
});

/** A job as the list gives it: without the report. */
export const listedOf = (job) => {
  const { report, manifest, changes_since_published, stale, has_private_copy, ...rest } = job;
  return rest;
};

export const pageOf = (results, over = {}) => ({ count: results.length, next: null, previous: null, results, ...over });

export const exclusionOf = (over = {}) => ({
  id: 3,
  organization_id: 2,
  user: { id: 21, name: "Ratan Tripura", username: "ratan", email: "ratan@preview.shoonya.invalid" },
  reason: "Asked not to be included",
  created_by: 1,
  created_at: "2026-12-20T09:00:00Z",
  ...over,
});

export const MEMBERS = [
  { id: 21, username: "ratan", email: "ratan@preview.shoonya.invalid", first_name: "Ratan", last_name: "Tripura", role: 1 },
  { id: 22, username: "mina", email: "mina@preview.shoonya.invalid", first_name: "Mina", last_name: "Reang", role: 2 },
];
