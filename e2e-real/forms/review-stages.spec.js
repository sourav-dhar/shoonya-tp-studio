// The release gate of the custom forms, review stages and refusals (card P7-2, tests M1-8 and M1-9): an annotator, a
// reviewer and a super checker on one project; accept, accept with changes, send back, validate, reject. The server
// refuses an answer on each of the three screens.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { test, expect, read, runId } = require("./support/test");
const { manifest } = require("../support/accounts");
const { createDataset, uploadCsv } = require("./support/owner");
const { createProject, addMember, publish, openSettings, pull } = require("./support/project");
const s = require("./support/annotate");
const { STRICT } = require("./support/form");
const { records, byRecord, taskIds } = require("./support/data");

const CSV = path.join(__dirname, "fixtures", "review.csv");

test.describe.configure({ mode: "serial" });
test.setTimeout(240000);

const run = runId();
const rows = byRecord(CSV);
const MARKER = { "s-plain": "kothaono", "s-change": "Ambassa", "s-back": "Frank", "s-reject": "Kailashahar" };
const ROUTE = { annotator: "task", reviewer: "review", superchecker: "SuperChecker" };
let projectId;
let tasks;

async function open(as, key, id) {
  const page = await as(key);
  await page.goto(`/#/projects/${projectId}/${ROUTE[key]}/${tasks[id]}`);
  await s.ready(page, MARKER[id]);
  return page;
}

/** A save the server takes: the screen reloads or moves on. Returns what was sent. */
async function stored(result, method = "PATCH") {
  expect(result.status, result.status === 200 ? "" : await result.response.text()).toBe(200);
  expect(result.response.request().method()).toBe(method);
  await result.response.frame().page().waitForLoadState("load");
  return result.sent;
}

/** M1-9: the server refuses; its words name the question, the page stays and the answers stay on screen. */
async function refused(page, send, question) {
  await page.evaluate(() => (window.__stayed = true));
  const result = await send();
  expect(result.status).toBe(400);
  const { message } = await result.response.json();
  expect(message).toContain(question);
  await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await page.evaluate(() => window.__stayed), "the page was not reloaded").toBe(true);
}

/** M1-15: on a 360 px phone each of these buttons of the review screens is wholly on the screen and not covered. */
async function onPhone(as, key, id, names) {
  const phone = await as(key, { viewport: { width: 360, height: 740 }, hasTouch: true });
  await phone.goto(`/#/projects/${projectId}/${ROUTE[key]}/${tasks[id]}`);
  await s.ready(phone, MARKER[id]);
  for (const name of names) await phone.getByRole("button", { name }).last().click({ trial: true, timeout: 5000 });
  for (const name of names) {
    const box = await phone.getByRole("button", { name }).last().boundingBox();
    expect([box.x >= 0, box.x + box.width <= 360], `${key}: ${name} at ${box.x} + ${box.width}`).toEqual([true, true]);
  }
}

const checked = (page, label) => expect(s.option(page, label).locator("input")).toBeChecked();
const statusOf = async (id) => (await read("owner", `/task/${tasks[id]}/`)).body.task_status;

test("set up: a super-check project with the strict form and three people", async ({ as }) => {
  const owner = await as("owner");
  const datasetId = await createDataset(owner, `Gate review records (${run})`, manifest().org.main);
  await uploadCsv(owner, datasetId, CSV);
  await expect.poll(async () => (await records(datasetId)).length, { timeout: 60000 }).toBe(4);
  projectId = await createProject(owner, {
    workspaceId: manifest().workspaces["kok-text"],
    datasetId,
    title: `Gate review stages (${run})`,
    form: STRICT,
    stage: "Super-Check Stage",
  });
  await addMember(owner, projectId, "Annotators", "annotator");
  await addMember(owner, projectId, "Reviewers", "reviewer");
  await addMember(owner, projectId, "Super Checkers", "superchecker");
  await publish(owner, projectId);
});

test("M1-9 (annotator): a refused answer is named and kept; the corrected one is stored", async ({ as }) => {
  const annotator = await as("annotator");
  await pull(annotator, projectId);
  tasks = await taskIds(projectId, rows);

  await open(as, "annotator", "s-plain");
  await s.pick(annotator, "Keep");
  await s.pick(annotator, "4");
  await s.textBox(annotator).fill("far too long for twelve");
  await refused(annotator, () => s.update(annotator), "Meaning in English");
  await checked(annotator, "Keep");
  await checked(annotator, "4");
  await expect(s.textBox(annotator)).toHaveValue("far too long for twelve");
  await s.textBox(annotator).fill("short");
  await stored(await s.update(annotator));

  for (const id of ["s-change", "s-back", "s-reject"]) {
    await open(as, "annotator", id);
    await s.pick(annotator, "Keep");
    await s.pick(annotator, "2");
    await s.textBox(annotator).fill(id);
    if (id === "s-change") await s.mark(annotator, "Place", "আগরতলা");
    await stored(await s.update(annotator));
    expect(await statusOf(id)).toBe("annotated");
  }
});

test("M1-8 and M1-9 (reviewer): accept, accept with changes, send back", async ({ as }) => {
  const reviewer = await as("reviewer");
  await pull(reviewer, projectId, "Review Tasks");

  await onPhone(as, "reviewer", "s-plain", [/Accept/, /Revise/, "Save task for later", "Go to next task"]);
  await open(as, "reviewer", "s-plain");
  await checked(reviewer, "Keep");
  await checked(reviewer, "4");
  await s.pick(reviewer, "Drop");
  await s.pick(reviewer, "নোংরা ভাষা");
  await s.pick(reviewer, "Duplicate 😀");
  await refused(reviewer, () => s.accept(reviewer), "Why drop it?");
  await checked(reviewer, "Drop");
  await checked(reviewer, "নোংরা ভাষা");
  await checked(reviewer, "Duplicate 😀");
  expect(await statusOf("s-plain")).toBe("annotated");
  await s.pick(reviewer, "Keep");
  await stored(await s.accept(reviewer));

  await open(as, "reviewer", "s-change");
  await s.pick(reviewer, "5");
  await s.mark(reviewer, "Place", "উদয়পুর");
  await stored(await s.accept(reviewer, "with Minor Changes"));

  await open(as, "reviewer", "s-back");
  await stored(await s.revise(reviewer));
  expect(await statusOf("s-back")).toBe("incomplete");

  await open(as, "reviewer", "s-reject");
  await stored(await s.accept(reviewer));

  expect(await statusOf("s-plain")).toBe("reviewed");
  expect(await statusOf("s-change")).toBe("reviewed");
});

test("M1-8: the annotator revises what was sent back and the reviewer accepts it", async ({ as }) => {
  const annotator = await open(as, "annotator", "s-back");
  await checked(annotator, "Keep");
  await checked(annotator, "2");
  await expect(s.textBox(annotator)).toHaveValue("s-back");
  await s.pick(annotator, "3");
  await s.mark(annotator, "Person", "David");
  await stored(await s.update(annotator));
  expect(await statusOf("s-back")).toBe("annotated");

  const reviewer = await open(as, "reviewer", "s-back");
  await checked(reviewer, "3");
  expect(await s.highlighted(reviewer)).toEqual(["David"]);
  await stored(await s.accept(reviewer));
  expect(await statusOf("s-back")).toBe("reviewed");
});

test("M1-8 and M1-9 (super checker): validate, validate with changes, reject", async ({ as }) => {
  const checker = await as("superchecker");
  await pull(checker, projectId, "Super Check Tasks");

  await onPhone(as, "superchecker", "s-plain", [/Validate/, /Reject/, "Save task for later", "Go to next task"]);
  await open(as, "superchecker", "s-plain");
  await checked(checker, "Keep");
  await stored(await s.validate(checker));

  await open(as, "superchecker", "s-change");
  // what the reviewer changed is what the super checker sees
  await checked(checker, "5");
  expect(await s.highlighted(checker)).toEqual(["আগরতলা", "উদয়পুর"]);
  await s.textBox(checker).fill("also far too long for it");
  await refused(checker, () => s.validate(checker, "Validated with Changes"), "Meaning in English");
  await expect(s.textBox(checker)).toHaveValue("also far too long for it");
  expect(await s.highlighted(checker)).toEqual(["আগরতলা", "উদয়পুর"]);
  expect(await statusOf("s-change")).toBe("reviewed");
  await s.textBox(checker).fill("checked");
  await stored(await s.validate(checker, "Validated with Changes"));

  await open(as, "superchecker", "s-back");
  await stored(await s.validate(checker));

  await open(as, "superchecker", "s-reject");
  await stored(await s.reject(checker));
  // back with the reviewer
  expect(await statusOf("s-reject")).toBe("annotated");
});

test("M1-8: the reviewer corrects a rejected task", async ({ as }) => {
  const reviewer = await open(as, "reviewer", "s-reject");
  await s.pick(reviewer, "1");
  await stored(await s.accept(reviewer, "with Major Changes"));
  expect(await statusOf("s-reject")).toBe("reviewed");
});

// DEFECT (backend): when the reviewer accepts a rejected task again, the server sets the super checker's row back to
// "unvalidated" but keeps its old answers, and the screen shows that row. "Validated No Changes" then makes the answer
// the super checker had rejected final, and the reviewer's correction is lost. Fix: empty that row's result when it is
// reset (tasks/views.py, where a REJECTED supercheck annotation becomes UNVALIDATED). Remove `test.fail` with the fix.
test("M1-8: the super checker is shown the reviewer's correction of a rejected task", async ({ as }) => {
  const checker = await open(as, "superchecker", "s-reject");
  // the screen is up with the form's answers; only the last check is expected to fail
  await checked(checker, "Keep");
  test.fail(true, "backend keeps the rejected answers in the super checker's row");
  await checked(checker, "1");
});

test("M1-8: the corrected task ends validated", async ({ as }) => {
  const checker = await open(as, "superchecker", "s-reject");
  // until the defect above is fixed the super checker has to pick the reviewer's correction again
  await s.pick(checker, "1");
  await stored(await s.validate(checker));
  expect(await statusOf("s-reject")).toBe("super_checked");
});

test("M1-8: the right answer is final at each stage", async ({ as }) => {
  const owner = await as("owner");
  await openSettings(owner, projectId);
  const [file] = await Promise.all([
    owner.waitForEvent("download"),
    owner.getByRole("button", { name: "Download JSONL" }).click(),
  ]);
  const out = Object.fromEntries(
    fs
      .readFileSync(await file.path(), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .map((row) => [row.external_id, row])
  );
  expect(Object.keys(out).sort()).toEqual(Object.keys(rows).sort());
  const answer = (id) => {
    const a = out[id].answers;
    return [out[id].stage, a.keep, a.reason, a.quality, a.meaning, (a.names || []).map((n) => n.text)];
  };
  expect(answer("s-plain")).toEqual(["super_checked", "keep", null, 4, "short", []]);
  expect(answer("s-change")).toEqual(["super_checked", "keep", null, 5, "checked", ["আগরতলা", "উদয়পুর"]]);
  expect(answer("s-back")).toEqual(["super_checked", "keep", null, 3, "s-back", ["David"]]);
  expect(answer("s-reject")).toEqual(["super_checked", "keep", null, 1, "s-reject", []]);
  for (const row of Object.values(out)) {
    expect([row.annotated_by, row.reviewed_by, row.super_checked_by]).toEqual([
      manifest().users.annotator,
      manifest().users.reviewer,
      manifest().users.superchecker,
    ]);
  }
});
