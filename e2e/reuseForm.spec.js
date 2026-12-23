const fs = require("node:fs");
const AxeBuilder = require("@axe-core/playwright").default;
const { test, expect } = require("@playwright/test");
const { mockBuilder, keepDrop, expectNoSideScroll, pressAt } = require("./support/schemaBuilder");

// Card P2-5: start from another project's form, and save and load a form as a JSON file, on the production build.

const PROJECTS = [
  { id: 12, title: "Tripura Bengali: keep or drop, second round", project_type: "CustomAnnotation" },
  { id: 9, title: "অতিদীর্ঘপ্রকল্পনামযাএকলাইনেধরেনা".repeat(3), project_type: "CustomAnnotation", is_archived: true },
];

/** The stored schema of project 12: the ready-made form with a removed question and a removed option. */
const stored = () => {
  const schema = JSON.parse(JSON.stringify(keepDrop));
  schema.questions[1].options.push({ code: "past", label: "A removed reason", deprecated: true });
  schema.questions.push({ name: "gone", title: "A removed question", type: "text", retired: true });
  return schema;
};

async function open(page, options) {
  const mocked = await mockBuilder(page, {
    fixtures: {
      "GET /projects/projects_list/optimized": PROJECTS,
      "GET /projects/12/schema": { active: { version: 2, schema: stored() } },
    },
    ...options,
  });
  await page.goto("/#/annotation-schema/new");
  await expect(page.getByRole("heading", { name: "Start from another project or a file" })).toBeVisible();
  return mocked;
}

const section = (page) => page.getByRole("region", { name: "Start from another project or a file" });
const questions = (page) => page.getByRole("heading", { level: 3, name: /^Question \d+$/ });
const shot = async (page, name) => {
  await section(page).evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await page.screenshot({ path: test.info().outputPath(`${name}.png`), animations: "disabled" });
};

async function copyProject(page) {
  await pressAt(page, page.getByRole("combobox", { name: "Project with custom questions" }));
  await pressAt(page, page.getByRole("option", { name: /second round/ }));
  await pressAt(page, page.getByRole("button", { name: "Start from this project's form" }));
  await expect(page.getByText(/^Loaded the form of/)).toContainText("1 removed question and 1 removed option were left out.");
  // the button is free again once the form has arrived
  await expect(page.getByRole("button", { name: "Start from this project's form" })).toBeEnabled();
}

test("another project's form is loaded without what was removed", async ({ page }) => {
  const { api } = await open(page);
  await pressAt(page, page.getByRole("combobox", { name: "Project with custom questions" }));
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath("project-list.png") });
  await page.keyboard.press("Escape");
  await copyProject(page);
  await expect(questions(page)).toHaveCount(keepDrop.questions.length);
  await expect(page.getByRole("textbox", { name: "Form title" })).toHaveValue(keepDrop.title);
  await expectNoSideScroll(page);
  await shot(page, "loaded-from-project");
  api.expectNoUnmatched();
});

test("a form is saved as a file and loaded again", async ({ page }) => {
  const { sent } = await open(page);
  await copyProject(page);
  const download = page.waitForEvent("download");
  await pressAt(page, page.getByRole("button", { name: "Save the form as a file" }));
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.form\.json$/);
  const text = fs.readFileSync(await file.path(), "utf8");
  const written = JSON.parse(text);
  expect(written.format).toBe(1);
  expect(text).not.toMatch(/retired|deprecated/);
  expect(sent.map((body) => body.schema)).toContainEqual(written);
  await expect(page.getByText(`Saved as ${file.suggestedFilename()}.`)).toBeVisible();
  await page.getByText(/^Saved as/).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: test.info().outputPath("saved.png") });

  await page.reload();
  await expect(questions(page)).toHaveCount(0);
  await page.getByTestId("schema-file").setInputFiles({ name: "mine.form.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await expect(page.getByText("Loaded the file “mine.form.json”.")).toBeVisible();
  await expect(questions(page)).toHaveCount(written.questions.length);
  await expect(page.getByRole("textbox", { name: "Form title" })).toHaveValue(written.title);
});

test("a file the server refuses changes nothing, and its markup stays text", async ({ page }) => {
  const problem = { path: "questions[0].title", code: "markup", message: "Angle brackets are not allowed." };
  await open(page, {
    preview: () => ({ status: 400, body: { message: "The questions are not valid.", problems: [problem], more: 0 } }),
  });
  const hostile = '{"__proto__":{"polluted":1},"title":"<img src=x onerror=window.__pwned=1>","questions":[{"title":"<script>window.__pwned=1</script>"}]}';
  await page.getByTestId("schema-file").setInputFiles({
    name: "<img src=x onerror=window.__pwned=1>.json",
    mimeType: "application/json",
    buffer: Buffer.from(hostile),
  });
  await expect(section(page).getByRole("alert")).toContainText("This file was not loaded. The questions are not valid.");
  await expect(section(page).getByRole("alert")).toContainText("Question 1, title: Angle brackets are not allowed.");
  await expect(questions(page)).toHaveCount(0);
  expect(await page.evaluate(() => [window.__pwned, {}.polluted])).toEqual([undefined, undefined]);
  await expectNoSideScroll(page);
  await shot(page, "refused-file");
});

test("the new controls have no axe violations", async ({ page }) => {
  await open(page);
  await copyProject(page);
  await page.getByRole("button", { name: "Save the form as a file" }).press("Enter");
  await expect(page.getByText(/^Saved as/)).toBeVisible();
  const found = await new AxeBuilder({ page })
    .include('section[aria-labelledby="schema-reuse"]')
    .include('section[aria-labelledby="schema-check"]')
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(found.violations.flatMap((v) => v.nodes.map((node) => `${v.id} ${node.target}`))).toEqual([]);
});
