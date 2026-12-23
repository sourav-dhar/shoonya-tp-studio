// The "Answers" and "Questions" pages of a running custom project (cards P3-5b and P2-3) against the real backend: the
// figures are those of the answers that were handed in, and a change published from the page loses none of them.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { test, expect, read, runId } = require("./support/test");
const { manifest } = require("../support/accounts");
const { createDataset, uploadCsv } = require("./support/owner");
const { createProject, addMember, publish, pull } = require("./support/project");
const s = require("./support/annotate");
const { FORM } = require("./support/form");
const { records, byRecord, taskIds, storedRows } = require("./support/data");

const CSV = path.join(__dirname, "fixtures", "review.csv");

test.describe.configure({ mode: "serial" });
test.setTimeout(240000);

const run = runId();
const rows = byRecord(CSV);
let projectId;
let tasks;
let handedIn; // what is stored for the three answered tasks

const stored = async () => {
  const out = {};
  for (const id of ["s-plain", "s-change", "s-back"])
    out[id] = (await storedRows(tasks[id])).map((row) => [row.annotation_status, row.result]);
  return out;
};

const main = (page) => page.getByRole("main");
const figures = (page, title) => page.getByRole("region", { name: title });
/** The count and the share of one option or level of one question. */
const counted = (page, title, option) =>
  figures(page, title).getByRole("row", { name: option }).getByRole("cell");

/** Opens "Answers" with the project page's own link, and waits for the figures. */
async function openAnswers(page) {
  await page.goto(`/#/projects/${projectId}`);
  await page.getByRole("link", { name: "Answers" }).click({ timeout: 30000 });
  await expect(page.getByRole("heading", { level: 1, name: "Answers" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Summary" })).toBeVisible({ timeout: 30000 });
}

/** The JSONL file the page's own button saves. */
async function download(page) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download JSONL" }).click(),
  ]);
  const text = fs.readFileSync(await file.path(), "utf8");
  expect(text).not.toContain("shoonya.invalid");
  return text.trim().split("\n").map((line) => JSON.parse(line));
}

test("set up: a project with three answers handed in", async ({ as }) => {
  const owner = await as("owner");
  const datasetId = await createDataset(owner, `Gate pages records (${run})`, manifest().org.main);
  await uploadCsv(owner, datasetId, CSV);
  await expect.poll(async () => (await records(datasetId)).length, { timeout: 60000 }).toBe(4);
  projectId = await createProject(owner, {
    workspaceId: manifest().workspaces["kok-text"],
    datasetId,
    title: `Gate pages (${run})`,
    form: FORM,
  });
  await addMember(owner, projectId, "Annotators", "annotator");
  await publish(owner, projectId);

  const annotator = await as("annotator");
  await pull(annotator, projectId);
  tasks = await taskIds(projectId, rows);
  const answer = async (id, marker, picks) => {
    await annotator.goto(`/#/projects/${projectId}/task/${tasks[id]}`);
    await s.ready(annotator, marker);
    for (const label of picks) await s.pick(annotator, label);
    expect((await s.update(annotator)).status).toBe(200);
    await annotator.waitForLoadState("load");
  };
  await answer("s-plain", "kothaono", ["Keep", "4"]);
  await answer("s-change", "Ambassa", ["Keep", "2"]);
  await answer("s-back", "Frank", ["Drop", "Duplicate 😀", "2"]);
  handedIn = await stored();
});

test("the Answers page counts what was handed in, and downloads it", async ({ as }) => {
  const owner = await as("owner");
  await openAnswers(owner);
  // tasks with answers, answers handed in, reviews accepted
  const summary = owner.getByRole("group", { name: "Summary" }).locator("dd");
  await expect(summary.nth(0)).toHaveText("3");
  await expect(summary.nth(1)).toHaveText("3");
  await expect(summary.nth(2)).toHaveText("0");
  await expect(counted(owner, "Keep or drop?", /^Keep\b/)).toHaveText(["2", "67%"]);
  await expect(counted(owner, "Keep or drop?", /^Drop\b/)).toHaveText(["1", "33%"]);
  await expect(counted(owner, "How good is it?", /^2\b/)).toHaveText(["2", "67%"]);
  await expect(counted(owner, "How good is it?", /^4\b/)).toHaveText(["1", "33%"]);
  await expect(counted(owner, "Why drop it?", /^Duplicate/)).toHaveText(["1", "100%"]);
  await expect(main(owner)).toContainText("This project asks for one annotator per task, so there is nothing to compare.");

  const out = await download(owner);
  expect(out.map((row) => row.external_id).sort()).toEqual(["s-back", "s-change", "s-plain"]);
});

test("the Questions page publishes a change to a project with answers, and none is lost", async ({ as }) => {
  const owner = await as("owner");
  await owner.goto(`/#/projects/${projectId}/projectsetting`);
  await owner.getByRole("tab", { name: "Questions" }).click();
  await owner.getByRole("link", { name: "Edit the questions" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Questions" })).toBeVisible();
  await expect(main(owner)).toContainText("Version 1 is in use.", { timeout: 30000 });
  await expect(main(owner)).toContainText("This project has annotations");

  const group = (scope, name) => scope.getByRole("group", { name, exact: true });
  await group(owner, "Question 3").getByRole("textbox", { name: "Question", exact: true }).fill("How good is this text?");
  const reasons = group(owner, "Question 2");
  await reasons.getByRole("button", { name: "Add option" }).click();
  await group(reasons, "Option 3").getByRole("textbox", { name: "Label" }).fill("Out of date");
  await group(reasons, "Option 3").getByRole("textbox", { name: /^Code/ }).fill("outdated");
  await group(reasons, "Option 2").getByRole("button", { name: "Remove option 2" }).click();

  await owner.getByRole("button", { name: "Check changes" }).click();
  // the server's dry run: a new title, a new option and a removed one
  await expect(main(owner).getByRole("status").filter({ hasText: "3 changes" })).toHaveText("3 changes, 2 with a warning.");
  await owner.getByRole("button", { name: "Publish version 2" }).click();
  const dialog = owner.getByRole("dialog");
  await expect(dialog).toContainText("This removes 1 option or label from the form.");
  await dialog.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(main(owner)).toContainText("Version 2 is published.", { timeout: 30000 });
  await expect(main(owner)).toContainText("Version 2 is in use.");

  const { body } = await read("owner", `/projects/${projectId}/schema/`);
  expect(body.active.version).toBe(2);
  expect(body.active.schema.questions[1].options.map((o) => [o.code, Boolean(o.deprecated)])).toEqual([
    ["dirty", false],
    ["duplicate", true],
    ["outdated", false],
  ]);
  // a screen is no longer given the removed choice; the other answers are as they were
  const now = await stored();
  expect([now["s-plain"], now["s-change"]]).toEqual([handedIn["s-plain"], handedIn["s-change"]]);
  expect(now["s-back"][0][1].map((r) => r.from_name)).toEqual(["q_keep", "q_quality"]);

  // the annotator's next task shows the new form
  const annotator = await as("annotator");
  await annotator.goto(`/#/projects/${projectId}/task/${tasks["s-reject"]}`);
  await s.ready(annotator, "Kailashahar");
  await expect(s.screen(annotator)).toContainText("How good is this text?");
  await s.pick(annotator, "Drop");
  await expect(s.option(annotator, "Out of date")).toBeVisible();
  await expect(s.option(annotator, "Duplicate 😀")).toHaveCount(0);

  // the old answer, saved again from the new form: the removed option is kept beside the new choice
  await annotator.goto(`/#/projects/${projectId}/task/${tasks["s-back"]}`);
  await s.ready(annotator, "Frank");
  await s.pick(annotator, "Out of date");
  expect((await s.update(annotator)).status).toBe(200);

  // and the Answers page of the new version counts both, and the download holds both
  await openAnswers(owner);
  await expect(figures(owner, "How good is this text?")).toBeVisible();
  await expect(counted(owner, "Why drop it?", /^Duplicate 😀 \(removed from the form\)/)).toHaveText(["1", "100%"]);
  await expect(counted(owner, "Why drop it?", /^Out of date/)).toHaveText(["1", "100%"]);
  await expect(owner.getByRole("group", { name: "Summary" }).locator("dd").nth(1)).toHaveText("3");
  const out = await download(owner);
  expect(out.find((row) => row.external_id === "s-back").answers.reason.sort()).toEqual(["duplicate", "outdated"]);
});
