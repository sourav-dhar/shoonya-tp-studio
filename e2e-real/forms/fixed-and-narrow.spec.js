// The release gate of the custom forms (card P7-2, tests M1-14 and M1-15): the common fixed project types still work
// as before, and the custom annotation screen is usable at 360 px, by keyboard alone, with no serious accessibility
// finding.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const AxeBuilder = require("@axe-core/playwright").default;
const { test, expect, runId } = require("./support/test");
const { manifest } = require("../support/accounts");
const { choose, createDataset, uploadCsv } = require("./support/owner");
const { createProject, addMember, publish, openSettings, pull } = require("./support/project");
const s = require("./support/annotate");
const { FORM } = require("./support/form");
const { records, byRecord, taskIds, storedRows } = require("./support/data");

const CSV = path.join(__dirname, "fixtures", "review.csv");
const rows = byRecord(CSV);
const run = runId();

test.describe.configure({ mode: "serial" });
test.setTimeout(240000);

const after = (label) => `xpath=//*[normalize-space(text())="${label}"]/following::*[@role="button"][1]`;

/** A project of a fixed type from a random share of a seeded dataset. */
async function createFixed(page, { type, dataset, language, title, percent }) {
  await page.goto(`/#/create-annotation-project/${manifest().workspaces["kok-text"]}`);
  await page.getByRole("textbox").nth(0).fill(title);
  await page.getByRole("textbox").nth(1).fill("Release gate test project");
  await choose(page, page.locator(after("Select a Category to Work in:")), "Translation");
  await choose(page, page.locator(after("Select a Project Type:")), type);
  if (language) await choose(page, page.locator(after("Target Language:")), language);
  await page.locator(after("Select sources to fetch data from:")).click();
  await page.getByRole("option", { name: dataset, exact: true }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Confirm Selections" }).click();
  // Random: "Batch" leaves out every item another batch project already holds, and says nothing (a finding)
  await choose(page, page.locator(after("Select Sampling Type:")), "Random");
  await page.locator('xpath=//*[normalize-space(text())="Sampling Percentage:"]/following::input[1]').fill(percent);
  const reloaded = page.waitForEvent("load", { timeout: 30000 });
  await page.getByRole("button", { name: "Create Project" }).click();
  await reloaded;
  await page.waitForURL(/#\/projects\/\d+$/);
  return Number(/(\d+)$/.exec(page.url())[1]);
}

const FIXED = [
  { type: "MonolingualTranslation", dataset: "Bengali sentences (seed)", language: "Kokborok", percent: "10" },
  { type: "TranslationEditing", dataset: "English to Kokborok pairs (seed)", percent: "1" },
];
const TYPED = "Twima kotor, কখগ 😀 as typed";
const AGAIN = `${TYPED}, then changed`;

for (const fixed of FIXED) {
  test(`M1-14: ${fixed.type}: annotate, save again, download`, async ({ as }) => {
    const owner = await as("owner");
    const id = await createFixed(owner, { ...fixed, title: `Gate ${fixed.type} (${run})` });
    await expect(owner.getByRole("paragraph").filter({ hasText: fixed.type })).toBeVisible({ timeout: 30000 });
    await addMember(owner, id, "Annotators", "annotator", fixed.type);
    await publish(owner, id);

    const annotator = await as("annotator");
    await pull(annotator, id, undefined, fixed.type);
    const taken = await (async () => {
      await annotator.goto(`/#/projects/${id}`);
      const link = annotator.getByRole("link", { name: "Annotate" }).first();
      await expect(link).toBeVisible({ timeout: 30000 });
      await link.click();
      await annotator.waitForURL(/\/task\/\d+$/);
      return Number(/(\d+)$/.exec(annotator.url())[1]);
    })();
    const box = annotator.locator(".lsf-main-view textarea").first();
    await expect(box).toBeVisible({ timeout: 30000 });
    await annotator.waitForTimeout(1500);
    await box.fill(TYPED);
    const first = await s.update(annotator);
    expect(first.status).toBe(200);
    // the screen has loaded again, and shows what was stored
    await expect(box).toHaveValue(TYPED, { timeout: 30000 });
    await annotator.waitForTimeout(1500);
    await box.fill(AGAIN);
    expect((await s.update(annotator)).status).toBe(200);
    await expect(box).toHaveValue(AGAIN, { timeout: 30000 });
    const stored = (await storedRows(taken))[0];
    expect(stored.annotation_status).toBe("labeled");
    expect(JSON.stringify(stored.result)).toContain(AGAIN);

    await openSettings(owner, id);
    // every status is chosen already
    await owner.getByRole("button", { name: /^Download project tasks/ }).click();
    const [file] = await Promise.all([
      owner.waitForEvent("download"),
      owner.getByRole("menuitem", { name: "CSV" }).click(),
    ]);
    const csv = fs.readFileSync(await file.path(), "utf8");
    expect(csv).toContain(AGAIN);
  });
}

// ---- M1-15 ----

let projectId;
let tasks;
const NARROW = { viewport: { width: 360, height: 740 }, hasTouch: true };
const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("M1-15: set up a custom project", async ({ as }) => {
  const owner = await as("owner");
  const datasetId = await createDataset(owner, `Gate narrow records (${run})`, manifest().org.main);
  await uploadCsv(owner, datasetId, CSV);
  await expect.poll(async () => (await records(datasetId)).length, { timeout: 60000 }).toBe(4);
  projectId = await createProject(owner, {
    workspaceId: manifest().workspaces["kok-text"],
    datasetId,
    title: `Gate narrow (${run})`,
    form: FORM,
  });
  await addMember(owner, projectId, "Annotators", "annotator");
  await publish(owner, projectId);
  const annotator = await as("annotator");
  await pull(annotator, projectId);
  tasks = await taskIds(projectId, rows);
});

test("M1-15: at 360 px every control is on the screen and a task can be saved", async ({ as }) => {
  const phone = await as("annotator", NARROW);
  await phone.goto(`/#/projects/${projectId}/task/${tasks["s-change"]}`);
  await s.ready(phone, "Ambassa");
  expect(await overflow(phone)).toBeLessThanOrEqual(0);
  // Label Studio's bar clips what does not fit: no sideways scroll is not enough
  for (const name of ["submit", "skip-task", "Go to next task", "Save task for later"]) {
    const box = await phone.getByRole("button", { name, exact: true }).last().boundingBox();
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(360);
  }
  const answer = await s.textBox(phone).boundingBox();
  expect(answer.x + answer.width, "the text box").toBeLessThanOrEqual(360);
  await s.pick(phone, "Keep");
  await s.pick(phone, "3");
  expect((await s.update(phone)).status).toBe(200);
});

test("M1-15: the annotation screen at 360 px has no serious accessibility finding", async ({ as }) => {
  const phone = await as("annotator", NARROW);
  await phone.goto(`/#/projects/${projectId}/task/${tasks["s-reject"]}`);
  await s.ready(phone, "Kailashahar");
  const axe = await new AxeBuilder({ page: phone }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const serious = axe.violations
    .filter((v) => ["serious", "critical"].includes(v.impact))
    .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
  expect(serious).toEqual([]);
});

// the app's own buttons on that screen: all named
test("M1-15: the app's own buttons on the annotation screen have names", async ({ as }) => {
  const phone = await as("annotator", NARROW);
  await phone.goto(`/#/projects/${projectId}/task/${tasks["s-back"]}`);
  await s.ready(phone, "Frank");
  const axe = await new AxeBuilder({ page: phone }).withRules(["button-name"]).analyze();
  expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.html.slice(0, 120)))).toEqual([]);
});

test("M1-15: the form can be filled and saved with the keyboard alone", async ({ as }) => {
  const page = await as("annotator");
  await page.goto(`/#/projects/${projectId}/task/${tasks["s-plain"]}`);
  await s.ready(page, "kothaono");
  const tabTo = async (target) => {
    for (let i = 0; i < 80; i += 1) {
      if (await target.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error("the control cannot be reached with Tab");
  };
  await tabTo(s.option(page, "Keep").locator("input"));
  await page.keyboard.press("Space");
  await checked(page, "Keep");
  await tabTo(s.option(page, "4").locator("input"));
  await page.keyboard.press("Space");
  await checked(page, "4");
  await tabTo(s.textBox(page));
  await page.keyboard.type("typed by keyboard");
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && /\/annotation\/\d+\/$/.test(r.url()) && !r.request().postDataJSON().auto_save
  );
  await tabTo(page.getByRole("button", { name: "submit" }));
  await page.keyboard.press("Enter");
  expect((await saved).status()).toBe(200);
  const stored = (await storedRows(tasks["s-plain"]))[0];
  expect(stored.result.map((r) => r.from_name).sort()).toEqual(["q_keep", "q_meaning", "q_quality"]);
});

// K-p7-1-4: the number box, through the real server.
test("an emptied number box stores no answer, and a typed 0 stays 0", async ({ as }) => {
  const page = await as("annotator");
  await page.goto(`/#/projects/${projectId}/task/${tasks["s-reject"]}`);
  await s.ready(page, "Kailashahar");
  const box = s.numberBox(page);
  const year = async () =>
    (await storedRows(tasks["s-reject"]))[0].result.filter((r) => r.from_name === "q_year").map((r) => r.value.number);
  // nothing answered: nothing shown
  await expect(box).toHaveValue("");
  await s.pick(page, "Keep");
  await s.pick(page, "3");
  for (const [typed, stored] of [
    ["1947", [1947]],
    ["", []],
    ["0", [0]],
  ]) {
    await box.press("ControlOrMeta+a");
    await box.press("Backspace");
    await box.pressSequentially(typed);
    expect((await s.update(page)).status).toBe(200);
    // the screen has loaded again, and shows what was stored
    await expect(box).toHaveValue(typed, { timeout: 30000 });
    expect(await year()).toEqual(stored);
    await page.waitForTimeout(1500);
  }
});

// DEFECT: Label Studio numbers the choices that have no key of their own, hidden questions included, in the order of
// the form. The rating "1" therefore gets the key 3, and the keys 1 and 2 tick the hidden "Why drop it?" options.
// The fix is in the form the backend generates (a key of its own for every level of a rating). Remove `test.fail`
// with the fix.
test("the number keys of a rating pick that number", async ({ as }) => {
  const page = await as("annotator");
  await page.goto(`/#/projects/${projectId}/task/${tasks["s-back"]}`);
  await s.ready(page, "Frank");
  await s.pick(page, "Keep");
  await page.keyboard.press("1");
  // only the last check is expected to fail: a set-up that breaks still fails the run
  test.fail(true, "Label Studio's automatic keys are shifted by the hidden question's options");
  await expect(s.option(page, "1").locator("input")).toBeChecked({ timeout: 3000 });
});

const checked = (page, label) => expect(s.option(page, label).locator("input")).toBeChecked();
