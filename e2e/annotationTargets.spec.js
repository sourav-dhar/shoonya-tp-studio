// Which annotation row each task screen writes, and when it writes nothing. These hold before and after the fixes in
// annotationSave.spec.js.
const { test, expect } = require("@playwright/test");
const {
  openScreen,
  answers,
  button,
  tick,
  hideTab,
  audited,
  textarea,
  annotationOf,
} = require("./support/annotationScreen");

const mine = (extra = {}) => annotationOf(21, { completed_by: 1, result: audited(), ...extra });
const theirs = (extra = {}) => annotationOf(21, { completed_by: 2, result: audited(), ...extra });
const reviewRow = (extra = {}) =>
  annotationOf(22, { completed_by: 1, annotation_type: 2, parent_annotation: 21, result: audited(), ...extra });
const superRow = (extra = {}) =>
  annotationOf(23, { completed_by: 1, annotation_type: 3, parent_annotation: 22, result: audited(), ...extra });

const newText = async (page, value) => page.locator("textarea:visible").first().fill(value);

// Long enough for a save that should not happen to have happened.
const settle = (page) => page.waitForTimeout(1500);

test("annotator: Update and Draft of an unchanged first answer write the annotator's own row", async ({ page }) => {
  const { writes } = await openScreen(page, { rows: [mine({ annotation_status: "draft" })] });
  await newText(page, "new text");
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0]).toMatchObject({ method: "PATCH", path: "/annotation/21/", annotation_status: "draft", task_id: "5" });
  expect(answers(writes()[0]).corrected_text).toEqual(["new text"]);
  await button(page, "Update").click();
  await expect.poll(() => writes().length).toBe(2);
  expect(writes()[1]).toMatchObject({ method: "PATCH", path: "/annotation/21/", annotation_status: "labeled" });
});

test("annotator: Skip writes the annotator's own row, without a result", async ({ page }) => {
  const { writes, writtenIds } = await openScreen(page, { rows: [mine({ annotation_status: "unlabeled" })] });
  await page.locator(".lsf-controls button, button").filter({ hasText: /^\s*Skip\s*$/ }).first().click();
  await expect.poll(() => writes().length).toBe(1);
  expect(writtenIds()).toEqual(["PATCH /annotation/21/"]);
  expect(writes()[0].annotation_status).toBe("skipped");
  expect(writes()[0]).not.toHaveProperty("result");
});

test("annotator: a task the reviewer accepted is read only: no Draft, no auto-save", async ({ page }) => {
  const rows = [mine({ annotation_status: "labeled" }), reviewRow({ completed_by: 3, annotation_status: "accepted" })];
  const { writes } = await openScreen(page, { rows, stage: 2 });
  await expect(page.getByText("This is the Reviewer's Annotation in read only mode")).toBeVisible();
  await expect(button(page, "Draft")).toHaveCount(0);
  await hideTab(page);
  await settle(page);
  expect(writes()).toEqual([]);
});

test("a manager who did not annotate the task writes nothing", async ({ page }) => {
  const { writes } = await openScreen(page, { rows: [theirs()], role: 4, task: { annotation_users: [2] } });
  await hideTab(page);
  await settle(page);
  expect(writes()).toEqual([]);
});

test("reviewer: Draft and auto-save write the review row after the first answer is removed", async ({ page }) => {
  const rows = [theirs(), reviewRow({ annotation_status: "draft" })];
  const { writes, writtenIds } = await openScreen(page, { screen: "review", rows, role: 2, stage: 2 });
  await tick(page, "Other");
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(2);
  expect(writtenIds()).toEqual(["PATCH /annotation/22/", "PATCH /annotation/22/"]);
  expect(writes()[0].auto_save).toBe(true);
  expect(writes()[1].annotation_status).toBe("draft");
  for (const write of writes()) expect(answers(write)).not.toHaveProperty("issues");
});

test("super checker: Draft and auto-save write the super check row after the first answer is removed", async ({ page }) => {
  const rows = [theirs(), reviewRow({ completed_by: 3, annotation_status: "accepted" }), superRow({ annotation_status: "draft" })];
  const { writes, writtenIds } = await openScreen(page, { screen: "SuperChecker", rows, role: 3, stage: 3 });
  await tick(page, "Other");
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(2);
  expect(writtenIds()).toEqual(["PATCH /annotation/23/", "PATCH /annotation/23/"]);
  expect(writes()[1].annotation_status).toBe("draft");
  for (const write of writes()) expect(answers(write)).not.toHaveProperty("issues");
});

test("annotator: a prediction on screen is never auto-saved into the row, even one with the row's number", async ({ page }) => {
  const predictions = [{ id: 21, model_version: "m", result: [textarea("corrected_text", "p1", ["PREDICTED"])] }];
  const { writes } = await openScreen(page, { rows: [mine({ annotation_status: "draft" })], predictions });
  await page.locator(".lsf-annotations-list__toggle").click();
  await page.getByLabel("prediction 1").dispatchEvent("click");
  await expect(page.getByText("PREDICTED")).toBeVisible();
  await hideTab(page);
  await settle(page);
  expect(writes()).toEqual([]);
});

for (const [name, setup] of Object.entries({
  reviewer: { screen: "review", role: 2, stage: 2, rows: () => [theirs(), reviewRow({ annotation_status: "draft" })] },
  "super checker": {
    screen: "SuperChecker",
    role: 3,
    stage: 3,
    rows: () => [theirs(), reviewRow({ completed_by: 3, annotation_status: "accepted" }), superRow({ annotation_status: "draft" })],
  },
})) {
  test(`${name}: a prediction on screen is not auto-saved into the ${name}'s row`, async ({ page }) => {
    const predictions = [{ id: 90, model_version: "m", result: [textarea("corrected_text", "p1", ["PREDICTED"])] }];
    const { screen, role, stage, rows } = setup;
    const { writes } = await openScreen(page, { screen, role, stage, rows: rows(), predictions });
    await page.locator(".lsf-annotations-list__toggle").click();
    await page.getByLabel(/^prediction/).dispatchEvent("click");
    await expect(page.getByText("PREDICTED")).toBeVisible();
    await hideTab(page);
    await settle(page);
    expect(writes()).toEqual([]);
  });
}
