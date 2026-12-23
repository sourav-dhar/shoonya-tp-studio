// The release gate of the custom forms, main path (card P7-1, tests M1-1 to M1-7): upload a CSV, build a form, create
// and publish the project, annotate it, download and export, and compare with the expected files written by hand.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { test, expect, read, runId } = require("./support/test");
const { API, manifest } = require("../support/accounts");
const { apiToken } = require("../support/login");
const { createDataset, uploadCsv } = require("./support/owner");
const { createProject, addMember, publish, openSettings } = require("./support/project");
const s = require("./support/annotate");
const { FORM } = require("./support/form");
const { records, byRecord, taskIds, storedRows } = require("./support/data");

const FIXTURES = path.join(__dirname, "fixtures");
const CSV = path.join(FIXTURES, "records.csv");
const expected = (name) => fs.readFileSync(path.join(FIXTURES, name), "utf8");

test.describe.configure({ mode: "serial" });
test.setTimeout(180000);

const run = runId();
const rows = byRecord(CSV);
const text = (id) => rows[id].text;
let datasetId;
let projectId;
let tasks; // external_id -> task id
let preview; // the builder's preview of the first record

const open = async (page, id, marker) => {
  await page.goto(`/#/projects/${projectId}/task/${tasks[id]}`);
  await s.ready(page, marker);
};

/** Saves with the screen's button: the row must be updated (M1-3), and the reloaded screen is waited for. */
async function save(page, marker, how = s.update) {
  const result = await how(page);
  expect(result.status, await result.response.text()).toBe(200);
  expect(result.response.request().method()).toBe("PATCH");
  await page.waitForLoadState("load");
  await s.ready(page, marker);
  return result.sent;
}

test("M1-1: an uploaded CSV arrives unchanged", async ({ as }) => {
  const owner = await as("owner");
  datasetId = await createDataset(owner, `Gate records (${run})`, manifest().org.main);
  await uploadCsv(owner, datasetId, CSV);
  await expect.poll(async () => (await records(datasetId)).length, { timeout: 60000 }).toBe(Object.keys(rows).length);
  for (const item of await records(datasetId)) {
    const row = rows[item.external_id];
    expect(item.fields_json).toEqual({ text: row.text, source: row.source });
    expect(item.language).toBe(row.language);
  }
  // and the dataset's own page shows them: a line break may be written as \n, never as the bare letter n
  await owner.goto(`/#/datasets/${datasetId}`);
  const table = owner.getByRole("grid");
  await expect(table).toContainText("ক্ষমা, জ্ঞান, যন্ত্র");
  await expect(table).toContainText("kotor.\\nSecond line");
  await expect(table).toContainText('<img src=x onerror="window.__pwned = 2">');
  await expect(table).toContainText("𑄌𑄋𑄴𑄟");
  expect(await owner.evaluate(() => window.__pwned)).toBeUndefined();
});

test("M1-2: a form with all six question types and a condition is stored as built", async ({ as }) => {
  const owner = await as("owner");
  projectId = await createProject(owner, {
    workspaceId: manifest().workspaces["kok-text"],
    datasetId,
    title: `Gate main path (${run})`,
    form: FORM,
    beforeCreate: async () => {
      const region = owner.getByRole("region", { name: "Preview (example, not saved)" });
      await expect(region.locator(".lsf-main-view")).toContainText("Mark the names");
      preview = await region.locator(".lsf-main-view").innerText();
    },
  });
  const { status, body } = await read("owner", `/projects/${projectId}/schema/`);
  expect(status).toBe(200);
  const { schema } = body.active;
  expect(schema.title).toBe(FORM.title);
  expect(schema.instructions).toBe(FORM.instructions);
  expect(schema.fields.map((f) => [f.name, f.type, f.source])).toEqual([
    ["text", "long_text", "text"],
    ["source", "metadata", "source"],
  ]);
  expect(schema.questions.map((q) => [q.name, q.title, q.type, q.required])).toEqual([
    ["keep", "Keep or drop?", "single_choice", true],
    ["reason", "Why drop it?", "multi_choice", true],
    ["quality", "How good is it?", "rating", true],
    ["year", "Year mentioned", "number", false],
    ["meaning", "Meaning in English", "text", false],
    ["names", "Mark the names", "span_labels", false],
  ]);
  const listed = (q) => (q.options || q.labels || []).map((o) => [o.code, o.label]);
  expect(schema.questions.map(listed)).toEqual(FORM.questions.map((q) => (q.options || []).map((o) => [o.code, o.label])));
  expect(schema.questions[1].visible_when).toEqual({ question: "keep", any_of: ["drop"] });
  expect(schema.questions[0].options.map((o) => o.hotkey)).toEqual(["k", "d"]);
});

test("M1-3: publish, pull and annotate; the preview was the annotation screen", async ({ as }) => {
  const owner = await as("owner");
  await addMember(owner, projectId, "Annotators", "annotator");
  await publish(owner, projectId);

  const annotator = await as("annotator");
  await annotator.goto(`/#/projects/${projectId}`);
  await annotator.getByRole("button", { name: /^Pull Size/ }).click();
  await annotator.getByRole("option").last().click();
  await annotator.getByRole("button", { name: "Pull New Batch" }).click();
  await expect(annotator.getByRole("button", { name: "Start Labelling Now" })).toBeEnabled();
  tasks = await taskIds(projectId, rows);
  expect(Object.keys(tasks).sort()).toEqual(Object.keys(rows).sort());

  await open(annotator, "r-bengali", "যুক্তাক্ষর");
  expect(await s.screen(annotator).innerText()).toBe(preview);
  await s.pick(annotator, "Keep");
  await s.pick(annotator, "4");
  // typed and not "added": Update must still take it
  await s.textBox(annotator).fill("Bengali conjuncts: ক্ষ, জ্ঞ");
  await save(annotator, "যুক্তাক্ষর");
  await expect(s.screen(annotator).locator("textarea").first()).toHaveValue("Bengali conjuncts: ক্ষ, জ্ঞ");
});

test("M1-4 and M1-6: draft, leave, return, change the first answer, submit; a hidden answer is not stored", async ({ as }) => {
  const annotator = await as("annotator");
  await open(annotator, "r-kokborok", "Ang Agartala");
  await s.pick(annotator, "Drop");
  await s.pick(annotator, "নোংরা ভাষা");
  await s.pick(annotator, "1");
  await s.mark(annotator, "Place", "Agartala");
  await s.mark(annotator, "Person", "David");
  const first = await save(annotator, "Ang Agartala", s.draft);
  expect(first.annotation_status).toBe("draft");

  await annotator.goto(`/#/projects/${projectId}`);
  await expect(annotator.getByRole("button", { name: "Pull New Batch" })).toBeVisible();
  await open(annotator, "r-kokborok", "Ang Agartala");
  await expect(s.option(annotator, "Drop").locator("input")).toBeChecked();
  await expect(s.option(annotator, "নোংরা ভাষা").locator("input")).toBeChecked();
  await expect(s.option(annotator, "1").locator("input")).toBeChecked();
  expect(await s.highlighted(annotator)).toEqual(["Agartala", "David"]);

  await s.mark(annotator, "Person", "Frank Vadia");
  await s.pick(annotator, "Keep");
  await expect(s.option(annotator, "নোংরা ভাষা")).toBeHidden();
  const sent = await save(annotator, "Ang Agartala");
  expect(sent.annotation_status).toBe("labeled");

  const stored = (await storedRows(tasks["r-kokborok"]))[0];
  expect(stored.annotation_status).toBe("labeled");
  expect(stored.result.map((r) => r.from_name).sort()).toEqual(["q_keep", "q_names", "q_names", "q_names", "q_quality"]);
});

test("M1-5: marks after emoji keep their text and place through save, reload, save", async ({ as }) => {
  const annotator = await as("annotator");
  await open(annotator, "r-emoji", "Twima");
  await s.pick(annotator, "Keep");
  await s.pick(annotator, "5");
  // out of text order on purpose
  await s.mark(annotator, "Place", "Ambassa");
  await s.mark(annotator, "Place", "Agartala");
  await s.mark(annotator, "Place", "Udaipur");
  const places = ["Agartala", "Udaipur", "Ambassa"].map((word) => s.at(text("r-emoji"), word, "place"));
  expect(s.marksOf(await save(annotator, "Twima"))).toEqual(places);
  expect(await s.highlighted(annotator)).toEqual(["Agartala", "Udaipur", "Ambassa"]);
  expect(s.marksOf(await save(annotator, "Twima"))).toEqual(places);
  expect(await s.highlighted(annotator)).toEqual(["Agartala", "Udaipur", "Ambassa"]);
  expect(s.marksOf((await storedRows(tasks["r-emoji"]))[0])).toEqual(places);
});

test("the awkward records are annotated", async ({ as }) => {
  const annotator = await as("annotator");

  await open(annotator, "r-markup", "not bold");
  // HTML-like text is shown as written; a script element is Label Studio's stub (design spec B.7)
  await expect(s.shownText(annotator)).toContainText('<ls-stub></ls-stub> <b>not bold</b> & <img src=x onerror="window.__pwned = 2"> end');
  await s.pick(annotator, "Keep");
  await s.pick(annotator, "2");
  await s.numberBox(annotator).fill("1947");
  await s.textBox(annotator).fill("=SUM(A1:A2)");
  await s.mark(annotator, "Person", "not bold");
  await save(annotator, "not bold");
  expect(await annotator.evaluate(() => window.__pwned)).toBeUndefined();

  await open(annotator, "r-formula", "HYPERLINK");
  await s.pick(annotator, "Drop");
  await s.pick(annotator, "Duplicate 😀");
  await s.pick(annotator, "নোংরা ভাষা");
  await s.pick(annotator, "3");
  await s.textBox(annotator).fill("+91 @cmd");
  await save(annotator, "HYPERLINK");

  await open(annotator, "r-chakma", "Agartala");
  await s.pick(annotator, "Keep");
  await s.pick(annotator, "5");
  await s.textBox(annotator).fill("𑄌𑄋𑄴𑄟 😀 ok");
  await s.mark(annotator, "Place", "Agartala");
  await s.mark(annotator, "Place", "Udaipur");
  await save(annotator, "Agartala");
  expect(await s.highlighted(annotator)).toEqual(["Agartala", "Udaipur"]);

  await open(annotator, "r-long", "Longend");
  await s.pick(annotator, "Keep");
  await s.pick(annotator, "1");
  await s.mark(annotator, "Person", "Longend");
  await save(annotator, "Longend");
});

test("M1-7: the downloads equal the expected files, the export writes the same, and no e-mail leaves", async ({ as }) => {
  const owner = await as("owner");
  await openSettings(owner, projectId);
  const download = async (type) => {
    const [file] = await Promise.all([
      owner.waitForEvent("download"),
      owner.getByRole("button", { name: `Download ${type}` }).click(),
    ]);
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${type.toLowerCase()}$`));
    return fs.readFileSync(await file.path(), "utf8");
  };

  const jsonl = await download("JSONL");
  expect(
    jsonl
      .replace(/"(record_id|project_id|task_id|annotated_by)":\d+/g, '"$1":0')
      .replace(/"uploaded_at":"[^"]*"/g, '"uploaded_at":"T"')
  ).toBe(expected("expected-main.jsonl"));
  await expect(owner.getByText("7 rows, one per finished task")).toBeVisible();

  const csv = await download("CSV");
  expect(
    csv
      .replace(/^\d+,(r-[a-z]+),\d+,1,\d+,/gm, "0,$1,0,1,0,")
      .replace(/,\d+,,,"\{""kind""/g, ',0,,,"{""kind""')
      .replace(/""uploaded_at"":""[^"]*""/g, '""uploaded_at"":""T""')
  ).toBe(expected("expected-main.csv"));

  for (const file of [jsonl, csv]) expect(file).not.toContain("shoonya.invalid");

  await owner.getByRole("button", { name: "Export Project into Dataset" }).click();
  await expect(owner.getByText("Tasks being written to the dataset: 7.")).toBeVisible();
  const answers = jsonl.trim().split("\n").map((line) => JSON.parse(line));
  const key = `p${projectId}`;
  await expect
    .poll(async () => (await records(datasetId)).filter((r) => r.answers_json?.[key]).length, { timeout: 60000 })
    .toBe(answers.length);
  const stored = await records(datasetId);
  expect(JSON.stringify(stored)).not.toContain("shoonya.invalid");
  for (const row of answers) {
    expect(stored.find((r) => r.id === row.record_id).answers_json[key].answers).toEqual(row.answers);
  }
});
