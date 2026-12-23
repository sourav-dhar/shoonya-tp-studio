// The number box of a custom form (K-p7-1-4). Label Studio 1.4.0 reads an emptied box as 0 and shows 0 in a box that
// holds no answer: an emptied box must store no answer, and a 0 that was typed must stay 0.
const { test, expect } = require("@playwright/test");
const { button, hideTab, annotationOf } = require("./support/annotationScreen");
const { openCustom } = require("./support/customScreen");

// The shape the backend generates: a heading for the question's title beside its control.
const form = (attributes = "") => `<View>
  <View><Header value="Text" size="4"/><Text name="f_text" value="$text"/></View>
  <View><Header value="Year mentioned" size="4"/><Number name="q_year" toName="f_text" ${attributes}/></View>
</View>`;

const year = (value) => ({
  id: "n1",
  from_name: "q_year",
  to_name: "f_text",
  type: "number",
  origin: "manual",
  value: { number: value },
});

const row = (id, completed_by, annotation_type, annotation_status, parent_annotation, result) =>
  annotationOf(id, { completed_by, annotation_type, annotation_status, parent_annotation, result });

// What each screen saves with, and the row it writes: the last of its rows.
const SCREENS = {
  annotator: {
    open: { screen: "task" },
    save: (page) => button(page, "Update").click(),
    rows: (result) => [row(21, 1, 1, "draft", null, result)],
  },
  reviewer: {
    open: { screen: "review", role: 2, stage: 2 },
    save: async (page) => {
      await button(page, "Accept").click();
      await page.getByRole("menuitem", { name: "with No Changes" }).click();
    },
    rows: (result) => [row(21, 2, 1, "labeled", null, result), row(22, 1, 2, "draft", 21, result)],
  },
  "super checker": {
    open: { screen: "SuperChecker", role: 3, stage: 3, task: { revision_loop_count: { super_check_count: 0 } } },
    save: async (page) => {
      await button(page, "Validate").click();
      await page.getByRole("menuitem", { name: "Validated No Changes" }).click();
    },
    rows: (result) => [
      row(21, 2, 1, "labeled", null, result),
      row(22, 3, 2, "accepted", 21, result),
      row(23, 1, 3, "draft", 22, result),
    ],
  },
};

const box = (page) => page.locator('.lsf-main-view input[type="number"]');
const open = (page, screen, result, attributes) =>
  openCustom(page, { xml: form(attributes), data: { text: "A line." }, rows: screen.rows(result), ...screen.open });
const numbers = (write) => write.result.filter((r) => r.from_name === "q_year").map((r) => r.value.number);

/** Empties the box the way a person does: everything selected, then one key. */
async function empty(page) {
  await box(page).press("ControlOrMeta+a");
  await box(page).press("Backspace");
}

for (const [name, screen] of Object.entries(SCREENS)) {
  test.describe(name, () => {
    test("an emptied box stores no answer", async ({ page }) => {
      const { sent } = await open(page, screen, [year(1947)]);
      await expect(box(page)).toHaveValue("1947");
      await empty(page);
      await expect(box(page)).toHaveValue("");
      await screen.save(page);
      await expect.poll(() => sent.length).toBe(1);
      expect(numbers(sent[0])).toEqual([]);
    });

    test("a box with no answer shows none and sends none", async ({ page }) => {
      const { sent } = await open(page, screen, []);
      await expect(box(page)).toHaveValue("");
      await screen.save(page);
      await expect.poll(() => sent.length).toBe(1);
      expect(numbers(sent[0])).toEqual([]);
    });

    test("a typed 0 is stored as 0", async ({ page }) => {
      const { sent } = await open(page, screen, []);
      await box(page).pressSequentially("0");
      await expect(box(page)).toHaveValue("0");
      await screen.save(page);
      await expect.poll(() => sent.length).toBe(1);
      expect(numbers(sent[0])).toEqual([0]);
    });

    test("a saved 0 is shown and sent again", async ({ page }) => {
      const { sent } = await open(page, screen, [year(0)]);
      await expect(box(page)).toHaveValue("0");
      await screen.save(page);
      await expect.poll(() => sent.length).toBe(1);
      expect(numbers(sent[0])).toEqual([0]);
    });
  });
}

test("a year typed again after the box was emptied is stored", async ({ page }) => {
  const { sent } = await open(page, SCREENS.annotator, [year(1947)]);
  await empty(page);
  await box(page).pressSequentially("-12");
  await expect(box(page)).toHaveValue("-12");
  await SCREENS.annotator.save(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(numbers(sent[0])).toEqual([-12]);
});

test("a fraction can be typed", async ({ page }) => {
  const { sent } = await open(page, SCREENS.annotator, [], 'step="0.1"');
  await box(page).pressSequentially("0.05");
  await expect(box(page)).toHaveValue("0.05");
  await SCREENS.annotator.save(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(numbers(sent[0])).toEqual([0.05]);
});

test("auto-save after the box was emptied sends no answer", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { sent } = await open(page, SCREENS.annotator, [year(1947)]);
  await empty(page);
  await hideTab(page);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].auto_save).toBe(true);
  expect(sent[0].result).toEqual([]);
  expect(errors).toEqual([]);
});

test("an emptied required number is asked for, not saved as 0", async ({ page }) => {
  const { sent } = await open(page, SCREENS.annotator, [year(1947)], 'required="true" requiredMessage="Give the year."');
  await empty(page);
  await SCREENS.annotator.save(page);
  await expect(page.getByText("Give the year.")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(sent).toEqual([]);
});

test("the all-tasks screen shows no 0 for a task with no answer", async ({ page }) => {
  await open(page, { open: { screen: "Alltask", role: 5 }, rows: (r) => [row(21, 2, 1, "labeled", null, r)] }, []);
  await expect(box(page)).toHaveValue("");
});
