// A Draft that is not sent must not turn the next save into a draft, on any of the three task screens. Label Studio's
// own check of required answers stops a save before the screen hears of it (K-p3-2a-1).
const { test, expect } = require("@playwright/test");
const { openScreen, button, annotationOf } = require("./support/annotationScreen");

// Cut down from semantic_textual_similarity_scale5.jsx: a required answer with nothing preselected.
const RATING = `<View>
  <Text name="input_text" value="$input_text"/>
  <Choices name="rating" toName="input_text" choice="single-radio" required="true" requiredMessage="Please select a rating">
    <Choice alias="1" value="Not equivalent"/>
    <Choice alias="5" value="Equivalent"/>
  </Choices>
</View>`;

// Cut down from monolingual_translation.jsx: a required box that starts empty.
const TRANSLATE = `<View>
  <Text name="input_text" value="$input_text"/>
  <TextArea name="output_text" toName="input_text" rows="5" transcription="true" showSubmitButton="true" maxSubmissions="1" editable="false" required="true"/>
</View>`;

const rated = () => [
  { id: "r1", from_name: "rating", to_name: "input_text", type: "choices", origin: "manual", value: { choices: ["1"] } },
];

const rating = { type: "SemanticTextualSimilarity_Scale5", config: RATING };
const unrated = () => annotationOf(21, { completed_by: 1, annotation_status: "unlabeled" });

const pickRating = (page) => page.getByRole("radio", { name: /^Equivalent/ }).click();

// Label Studio's "Submit annotation" key (Command on a Mac). It does not listen while an input has the focus.
const shortcut = async (page) => {
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press("ControlOrMeta+Enter");
};

// Label Studio says which answer is missing and saves nothing.
async function blocked(page, message, writes) {
  await expect(page.getByText(message)).toBeVisible();
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText(message)).toBeHidden();
  await page.waitForTimeout(700);
  expect(writes()).toEqual([]);
}

const statuses = (writes) => () => writes().map((write) => write.annotation_status);

test.describe("annotator", () => {
  test("after a Draft stopped by a required rating, Update submits", async ({ page }) => {
    const { writes } = await openScreen(page, { ...rating, rows: [unrated()] });
    await button(page, "Draft").click();
    await blocked(page, "Please select a rating", writes);
    await pickRating(page);
    await button(page, "Update").click();
    await expect.poll(statuses(writes)).toEqual(["labeled"]);
  });

  test("after a Draft stopped by a required rating, the keyboard shortcut submits", async ({ page }) => {
    const { writes } = await openScreen(page, { ...rating, rows: [unrated()] });
    await button(page, "Draft").click();
    await blocked(page, "Please select a rating", writes);
    await pickRating(page);
    await shortcut(page);
    await expect.poll(statuses(writes)).toEqual(["labeled"]);
  });

  test("after a Draft of a new annotation is stopped, Submit submits", async ({ page }) => {
    const rows = [];
    const { writes } = await openScreen(page, {
      ...rating,
      rows,
      fixtures: { "POST /annotation": (request) => ({ id: 21, ...request.postDataJSON() }) },
    });
    await button(page, "Draft").click();
    await blocked(page, "Please select a rating", writes);
    await pickRating(page);
    await button(page, "(Submit|Update)").click();
    await expect.poll(statuses(writes)).toEqual(["labeled"]);
  });

  test("after a Draft stopped by an empty required box, Update submits what is then typed", async ({ page }) => {
    const { writes } = await openScreen(page, {
      type: "MonolingualTranslation",
      config: TRANSLATE,
      rows: [unrated()],
    });
    await button(page, "Draft").click();
    await blocked(page, 'Input for the textarea "output_text" is required.', writes);
    await page.locator(".lsf-main-view textarea, .lsf-editor textarea").first().fill("Twima");
    await button(page, "Update").click();
    await expect.poll(statuses(writes)).toEqual(["labeled"]);
    expect(writes()[0].result[0].value.text).toEqual(["Twima"]);
  });

  test("after a Draft whose read of the stored row fails, Update submits", async ({ page }) => {
    const { writes } = await openScreen(page, {
      ...rating,
      rows: [annotationOf(21, { completed_by: 1, annotation_status: "unlabeled", result: rated() })],
    });
    await page.route(
      "http://api.test/task/5/annotations/",
      (route) => route.fulfill({ status: 500, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" }),
      { times: 1 }
    );
    await button(page, "Draft").click();
    await expect(page.getByText("Error in saving annotation")).toBeVisible();
    expect(writes()).toEqual([]);
    await page.waitForTimeout(700);
    await button(page, "Update").click();
    await expect.poll(statuses(writes)).toEqual(["labeled"]);
  });

  test("with the answer in, Draft still saves a draft", async ({ page }) => {
    const { writes } = await openScreen(page, { ...rating, rows: [unrated()] });
    await pickRating(page);
    await button(page, "Draft").click();
    await expect.poll(statuses(writes)).toEqual(["draft"]);
  });
});

// Every button of these two screens names the status it sends, so a stopped Draft leaves nothing behind.
const CHECKERS = {
  reviewer: {
    screen: "review",
    role: 2,
    stage: 2,
    status: "accepted",
    accept: async (page) => {
      await button(page, "Accept").click();
      await page.getByRole("menuitem", { name: "with No Changes" }).click();
    },
    rows: () => [
      annotationOf(21, { completed_by: 2, result: rated() }),
      annotationOf(22, { completed_by: 1, annotation_type: 2, annotation_status: "draft", parent_annotation: 21 }),
    ],
  },
  "super checker": {
    screen: "SuperChecker",
    role: 3,
    stage: 3,
    status: "validated",
    accept: async (page) => {
      await button(page, "Validate").click();
      await page.getByRole("menuitem", { name: "Validated No Changes" }).click();
    },
    rows: () => [
      annotationOf(21, { completed_by: 2, result: rated() }),
      annotationOf(22, { completed_by: 3, annotation_type: 2, annotation_status: "accepted", parent_annotation: 21, result: rated() }),
      annotationOf(23, { completed_by: 1, annotation_type: 3, annotation_status: "draft", parent_annotation: 22 }),
    ],
  },
};

for (const [name, { screen, role, stage, status, accept, rows }] of Object.entries(CHECKERS)) {
  test(`${name}: after a Draft stopped by a required rating, the next button sends its own status`, async ({ page }) => {
    const { writes } = await openScreen(page, { ...rating, screen, role, stage, rows: rows() });
    await button(page, "Draft").click();
    await blocked(page, "Please select a rating", writes);
    await pickRating(page);
    // the shortcut saves nothing here: these screens have no Update of their own
    await shortcut(page);
    await page.waitForTimeout(700);
    expect(writes()).toEqual([]);
    await accept(page);
    await expect.poll(statuses(writes)).toEqual([status]);
  });
}
