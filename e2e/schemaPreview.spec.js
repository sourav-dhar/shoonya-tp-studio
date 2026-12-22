const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { pwnedAnywhere, countAnywhere } = require("./support/frames");
const F = require("./support/customSchemaFixtures");
const { projectOf, taskOf } = require("./support/lsfFixtures");
const { keepDrop, previewAnswer, mockBuilder, useKeepDrop, expectNoSideScroll, pressAt } = require("./support/schemaBuilder");

// The live preview (pipeline card P2-2a) on the production build: the real Label Studio 1.4.0 with the form the server
// generated (mocked here with the backend's golden file), on the desktop and the 360 px phone.

const region = (page) => page.getByRole("region", { name: "Preview (example, not saved)" });
const radio = (page, text) => region(page).locator(".ant-radio-wrapper").filter({ hasText: text });
const toggle = (page) => region(page).getByRole("checkbox", { name: "Show preview" });

async function openPreview(page, options) {
  const mocked = await mockBuilder(page, options);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto("/#/annotation-schema/new?dataset=7");
  await useKeepDrop(page);
  // shown from the start on a wide screen, behind the switch on a phone
  const phone = page.viewportSize().width < 900;
  await expect(toggle(page)).toBeChecked({ checked: !phone });
  if (phone) await pressAt(page, toggle(page));
  await expect(radio(page, "Drop")).toBeVisible();
  return { ...mocked, errors };
}

test("shows the server's form, lets the owner try it and cannot submit", async ({ page }) => {
  const { api, sent, errors } = await openPreview(page);
  expect(sent.at(-1).dataset_instance_id).toBe(7);
  await expect(region(page).locator(".lsf-richtext__container")).toHaveText("The first record of the dataset.");
  await expect(region(page).getByText("Why drop it?")).toBeHidden();

  await page.getByRole("heading", { name: "Form builder" }).click(); // the keyboard is on the page, not in a control
  await page.keyboard.press("d");
  await expect(region(page).getByText("Why drop it?")).toBeVisible();

  await expect(region(page).getByRole("button", { name: /^(Submit|Update|Skip)$/ })).toHaveCount(0);
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Alt+Enter");
  await page.waitForTimeout(300);
  expect(api.calls.filter((call) => call.method !== "GET" && !call.url.includes("/schema/preview/"))).toEqual([]);

  // a change of the form replaces the screen: one form, the new one, and its keys still work
  const first = page.getByRole("group", { name: "Question 1", exact: true });
  await first.getByRole("textbox", { name: /^Question/ }).fill("Is it worth keeping?");
  await expect(region(page).getByRole("heading", { name: "Is it worth keeping?" })).toBeVisible();
  await expect(region(page).getByRole("heading", { name: "Keep this document?" })).toHaveCount(0);
  await expect(radio(page, "Drop")).toHaveCount(1);
  await expect(region(page).getByText("Why drop it?")).toBeHidden();
  await page.getByRole("heading", { name: "Form builder" }).click();
  await page.keyboard.press("d");
  await expect(region(page).getByText("Why drop it?")).toBeVisible();

  // hidden, the screen is taken down and its keys do nothing
  await pressAt(page, toggle(page));
  await expect(region(page).locator(".ant-radio-wrapper")).toHaveCount(0);
  await page.getByRole("heading", { name: "Form builder" }).click();
  await page.keyboard.press("k");
  expect(errors).toEqual([]);
});

// Label Studio binds Enter for the whole document and stops its default, which would take it from every button and link.
test("Enter still presses buttons while and after a preview is shown", async ({ page }) => {
  await openPreview(page);
  const enterOn = async (name) => {
    await page.getByRole("button", { name, exact: true }).focus();
    await page.keyboard.press("Enter");
  };
  await enterOn("Add question");
  await expect(page.getByRole("group", { name: "Question 5", exact: true })).toBeVisible();
  await pressAt(page, toggle(page));
  await expect(region(page).locator(".ant-radio-wrapper")).toHaveCount(0);
  await enterOn("Add question");
  await expect(page.getByRole("group", { name: "Question 6", exact: true })).toBeVisible();
});

// The annotation screens also load the vendored build, which takes window.HtxHotkeys over from the preview's copy.
test("Enter still presses buttons after a preview, an annotation screen and a preview again", async ({ page }) => {
  const project = projectOf("CustomAnnotation", { label_config: F.KEEP_DROP_GOLDEN_XML, tgt_language: "en" });
  await openPreview(page, {
    fixtures: {
      "GET /projects/1": project,
      "GET /task/5": taskOf(previewAnswer({ schema: keepDrop }).task_data, { revision_loop_count: {} }),
      "GET /task/5/annotations": [],
      "GET /task/5/predictions": [],
    },
  });
  // in the same application, without a reload
  await page.evaluate(() => {
    window.__sameApp = true;
    window.location.hash = "#/projects/1/task/5";
  });
  await page.getByRole("button", { name: "Back to Project" }).waitFor({ timeout: 20000 });
  await expect(page.getByRole("heading", { name: "Keep this document?" })).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = "#/annotation-schema/new?dataset=7";
  });
  await useKeepDrop(page);
  if (page.viewportSize().width < 900) await pressAt(page, toggle(page));
  await expect(radio(page, "Drop")).toBeVisible();
  expect(await page.evaluate(() => window.__sameApp)).toBe(true);

  await page.getByRole("button", { name: "Add question", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Question 5", exact: true })).toBeVisible();
});

test("hostile sample text in the preview is shown as text", async ({ page }) => {
  const { sent } = await openPreview(page);
  const hostile = '<img src=x onerror="window.__pwned=1"><svg onload="window.__pwned=2"></svg> $f_url {{7*7}}';
  await region(page).getByRole("textbox", { name: "Sample text (optional)" }).fill(hostile);
  await expect(region(page).locator(".lsf-richtext__container")).toHaveText(hostile);
  expect(sent.at(-1).sample_fields).toEqual({ text: hostile });
  expect(await pwnedAnywhere(page)).toEqual([]);
  expect(await countAnywhere(page, "img[src=x], svg[onload]")).toBe(0);
});

test("a draft with a problem shows it instead of the preview", async ({ page }) => {
  await mockBuilder(page, {
    preview: () => ({
      status: 400,
      body: {
        message: "The questions are not valid.",
        problems: [{ path: "questions[0].options[1].code", code: "duplicate", message: "This code is used twice." }],
        more: 0,
      },
    }),
  });
  await page.goto("/#/annotation-schema/new?dataset=7");
  await useKeepDrop(page);
  if (page.viewportSize().width < 900) await pressAt(page, toggle(page));
  await expect(region(page).getByText("Question 1 (Keep this document?), option 2, code: This code is used twice.")).toBeVisible();
  await expect(region(page).locator(".lsf-wrapper")).toHaveCount(0);
});

test("with the preview shown the page is axe clean and fits", async ({ page }) => {
  await openPreview(page);
  await expectNoSideScroll(page);
  // Label Studio's own screen is not ours to change here (the annotation screens are phases 4 and 5)
  const results = await new AxeBuilder({ page })
    .exclude("header")
    .exclude('[data-testid="ls-preview"]')
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(results.violations).toEqual([]);
  await region(page).scrollIntoViewIfNeeded();
  const path = test.info().outputPath("schema-preview.png");
  await page.screenshot({ path, fullPage: true });
  await test.info().attach("schema-preview", { path, contentType: "image/png" });
});
