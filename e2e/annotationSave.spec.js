// Edits on the Label Studio task screens reach the server. The annotation row is the one Label Studio was given, not
// the one whose first answer has the same id as the first answer on screen (an answer that is removed, or ticked
// again, changes that id, and the save was skipped without a word).
const { test, expect } = require("@playwright/test");
const {
  openScreen,
  answers,
  button,
  tick,
  hideTab,
  audited,
  choices,
  textarea,
  annotationOf,
  TICKS,
} = require("./support/annotationScreen");

const mine = (extra = {}) => annotationOf(21, { completed_by: 1, result: audited(), ...extra });
const reviewRow = (extra = {}) =>
  annotationOf(22, { completed_by: 3, annotation_type: 2, parent_annotation: 21, result: audited(), ...extra });

// Takes the first answer away, then does more work.
async function editAfterRemovingFirstAnswer(page) {
  await tick(page, "Other");
  await page.locator("textarea:visible").first().fill("A LOT OF NEW WORK");
}

const expectTheEdit = (write) => {
  expect(write).toMatchObject({ method: "PATCH", path: "/annotation/21/", task_id: "5" });
  expect(answers(write)).not.toHaveProperty("issues");
  expect(answers(write).corrected_text).toEqual(["A LOT OF NEW WORK"]);
};

const settle = (page) => page.waitForTimeout(1500);

for (const status of ["draft", "labeled", "to_be_revised", "skipped"]) {
  test(`a ${status} annotation: Update saves after the first answer is removed`, async ({ page }) => {
    const { writes, rows } = await openScreen(page, { rows: [mine({ annotation_status: status })] });
    await editAfterRemovingFirstAnswer(page);
    await button(page, "Update").click();
    await expect.poll(() => writes().length).toBe(1);
    expectTheEdit(writes()[0]);
    expect(writes()[0].annotation_status).toBe("labeled");
    expect(rows[0].result.map((r) => r.from_name)).not.toContain("issues");
  });
}

test("Draft saves after the first answer is removed", async ({ page }) => {
  const { writes } = await openScreen(page, { rows: [mine({ annotation_status: "draft" })] });
  await editAfterRemovingFirstAnswer(page);
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expectTheEdit(writes()[0]);
  expect(writes()[0].annotation_status).toBe("draft");
});

test("auto-save saves after the first answer is removed", async ({ page }) => {
  const { writes } = await openScreen(page, { rows: [mine({ annotation_status: "draft" })] });
  await editAfterRemovingFirstAnswer(page);
  // Label Studio takes a box's text when the box loses focus.
  await page.locator("textarea:visible").first().blur();
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  expectTheEdit(writes()[0]);
  expect(writes()[0]).toMatchObject({ annotation_status: "draft", auto_save: true });
});

test("an issue swapped for another one is saved", async ({ page }) => {
  const { writes } = await openScreen(page, { rows: [mine({ annotation_status: "draft" })] });
  await tick(page, "Other");
  await tick(page, "Wrong script");
  await button(page, "Update").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(answers(writes()[0]).issues).toEqual(["Wrong script"]);
});

// A reviewer's row carries the same answer ids as the annotator's, and may be empty: neither may be written.
for (const [name, result] of [
  ["a copy of the answers", audited()],
  ["no answers", []],
]) {
  test(`sent back for revision: only the annotator's row is written when the review row holds ${name}`, async ({ page }) => {
    const rows = [mine({ annotation_status: "to_be_revised" }), reviewRow({ annotation_status: "to_be_revised", result })];
    const { writes, writtenIds } = await openScreen(page, { rows, stage: 2 });
    await page.locator("textarea:visible").first().fill("revised");
    await hideTab(page);
    await expect.poll(() => writes().length).toBeGreaterThan(0);
    await settle(page);
    expect(writtenIds()).toEqual(["PATCH /annotation/21/"]);
    await button(page, "Update").click();
    await expect.poll(() => writes().length).toBe(2);
    await settle(page);
    expect(writtenIds()).toEqual(["PATCH /annotation/21/", "PATCH /annotation/21/"]);
  });
}

test("every answer removed: auto-save and Update write an empty result to the annotator's row only", async ({ page }) => {
  const result = [choices("issues", "i1", ["Other"])];
  const rows = [
    mine({ annotation_status: "to_be_revised", result }),
    reviewRow({ annotation_status: "to_be_revised", result: [] }),
  ];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { writes, writtenIds } = await openScreen(page, { rows, config: TICKS, stage: 2 });
  await tick(page, "Other");
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0].result).toEqual([]);
  await button(page, "Update").click();
  await expect.poll(() => writes().length).toBe(2);
  await settle(page);
  expect(writtenIds()).toEqual(["PATCH /annotation/21/", "PATCH /annotation/21/"]);
  expect(writes()[1].result).toEqual([]);
  expect(errors).toEqual([]);
});

// Label Studio leaves out, without a word, a stored answer its config has no place for. Saving what is left on screen
// without anybody asking would delete it.
test("a row with an answer the screen cannot show is not auto-saved, and the annotator is told", async ({ page }) => {
  const result = [...audited(), textarea("a_box_the_config_lost", "x1", ["kept"])];
  const { writes, rows } = await openScreen(page, { rows: [mine({ annotation_status: "draft", result })] });
  await expect(page.getByText("Some saved answers cannot be shown")).toBeVisible();
  await expect(page.getByText("Auto-save enabled for this scenario.")).toHaveCount(0);
  await hideTab(page);
  await settle(page);
  expect(writes()).toEqual([]);
  expect(rows[0].result).toHaveLength(4);
});

test("auto-save of a skipped annotation sends the answers", async ({ page }) => {
  const { writes } = await openScreen(page, { rows: [mine({ annotation_status: "skipped" })] });
  await tick(page, "Other");
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0]).toMatchObject({ path: "/annotation/21/", annotation_status: "skipped", auto_save: true });
  expect(answers(writes()[0])).toHaveProperty("corrected_text");
});
