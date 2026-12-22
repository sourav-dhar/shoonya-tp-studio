const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");
const keepDrop = require("../src/ui/pages/container/AnnotationSchema/__fixtures__/presets/web_text_keep_drop.json");

// The form builder (pipeline card P2-1b) on the production build, with a mocked API: desktop and the 360 px phone.

const ME_BY_ROLE = (role) => ({
  id: 1,
  email: `role${role}@preview.shoonya.invalid`,
  username: `role${role}`,
  role,
  organization: { id: 2, title: "Main" },
});

const PRESETS = [{ id: "web_text_keep_drop", title: keepDrop.title, description: keepDrop.instructions, schema: keepDrop }];
const COLUMNS = [
  { key: "text", kinds: ["str"], samples: ["<View>a sample document</View>"], present_in: 20 },
  { key: "url", kinds: ["str"], samples: ["https://example.invalid/a/rather/long/address/that/does/not/break/anywhere/at/all"], present_in: 20 },
];
const DUPLICATE = {
  message: "The questions are not valid.",
  problems: [{ path: "questions[0].options[2].code", code: "duplicate", message: "This code is used twice." }],
  more: 0,
};

async function openBuilder(page, role, answer = DUPLICATE) {
  const api = await mockApi(page, {
    fixtures: {
      "GET /users/account/me/fetch": ME_BY_ROLE(role),
      "GET /projects/schema/presets": PRESETS,
      "GET /data/instances/7/columns": COLUMNS,
    },
  });
  // The server answers a schema with problems with a 400 that carries them.
  const sent = [];
  await page.route("http://api.test/projects/schema/preview/", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    sent.push(route.request().postData());
    return route.fulfill({
      status: 400,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(answer),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "role@preview.shoonya.invalid");
  });
  await page.goto("/#/annotation-schema/new?dataset=7");
  return { api, sent };
}

// The signed-in mobile app bar is wider than 360 px today (K-112), so the builder's own content is measured.
async function expectNoSideScroll(page) {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const wide = await page.evaluate(
    (limit) =>
      [...document.querySelectorAll("main, main *")]
        .filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > limit + 0.5)
        .map((el) => `${el.tagName} ${el.textContent.slice(0, 40)}`),
    width
  );
  expect(wide).toEqual([]);
}

// On the phone project the app bar makes the page 401px wide (K-112), so the visual viewport is offset from the
// layout viewport and Playwright's own hit test misses. A real pointer at the button's place reaches it.
async function pressAt(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

const analyze = (page) => new AxeBuilder({ page }).exclude("header").withTags(["wcag2a", "wcag2aa"]).analyze();

test("load the keep/drop preset, add a Bengali option with a typed code, see the server's duplicate problem", async ({ page }) => {
  const { sent } = await openBuilder(page, 5);
  await expect(page.getByRole("heading", { level: 1, name: "Form builder" })).toBeVisible();

  await page.getByRole("button", { name: /^Ready-made form/ }).click();
  await page.getByRole("option", { name: keepDrop.title }).click();
  await page.getByRole("button", { name: "Use this form" }).click();

  const question = page.getByRole("group", { name: "Question 1", exact: true });
  await expect(question.getByRole("textbox", { name: /^Question/ })).toHaveValue("Keep this document?");
  await question.getByRole("button", { name: "Add option" }).click();
  const option = question.getByRole("group", { name: "Option 3", exact: true });
  await expect(option.getByRole("textbox", { name: /^Label/ })).toBeFocused();
  await option.getByRole("textbox", { name: /^Label/ }).fill("রাখুন");
  const code = option.getByRole("textbox", { name: /^Code/ });
  await expect(code).toHaveValue("");
  await expect(option.getByText(/Type a code yourself/)).toBeVisible();
  await code.fill("keep");

  await pressAt(page, page.getByRole("button", { name: "Check the form" }));
  await expect(page.getByRole("alert").filter({ hasText: "option 3, code: This code is used twice." })).toBeVisible();

  const body = JSON.parse(sent[0]);
  expect(Object.keys(body)).toEqual(["schema"]);
  expect(sent[0]).not.toContain("<View");
  expect(body.schema.questions[0].options[2]).toEqual({ code: "keep", label: "রাখুন" });

  await expectNoSideScroll(page);
  expect((await analyze(page)).violations).toEqual([]);
});

const BESIDE = {
  message: "The questions are not valid.",
  problems: [
    { path: "questions[2].max", code: "out_of_range", message: "This must be between 2 and 10." },
    { path: "questions[3].visible_when.any_of", code: "too_few", message: "At least 1 item is needed." },
  ],
  more: 0,
};

// Card P2-1c: a condition and a type's settings by keyboard, and each problem beside its control.
test("set a condition and a setting with the keyboard, then follow a problem to its control", async ({ page }) => {
  const { sent } = await openBuilder(page, 6, BESIDE);
  await page.getByRole("button", { name: /^Ready-made form/ }).click();
  await page.getByRole("option", { name: keepDrop.title }).click();
  await page.getByRole("button", { name: "Use this form" }).click();

  const comment = page.getByRole("group", { name: "Question 4", exact: true });
  await comment.getByRole("button", { name: "Add a condition" }).focus();
  await page.keyboard.press("Enter");
  const source = comment.getByRole("button", { name: /^Earlier question/ });
  await expect(source).toBeFocused();
  await expect(source).toContainText("Question 1: Keep this document?");
  await comment.getByRole("checkbox", { name: "Keep", exact: true }).focus();
  await page.keyboard.press("Space");
  await expect(comment.getByText("Shown only when “Keep this document?” is “Keep”.")).toBeVisible();

  const quality = page.getByRole("group", { name: "Question 3", exact: true });
  await quality.getByRole("textbox", { name: "Words for 2" }).fill("দুর্বল");

  // a row moved with the keyboard keeps the focus
  await page.getByRole("button", { name: "Move question 3 up" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Move question 2 up" })).toBeFocused();
  await page.getByRole("button", { name: "Move question 2 down" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Move question 3 down" })).toBeFocused();

  await pressAt(page, page.getByRole("button", { name: "Check the form" }));
  const to = quality.getByRole("button", { name: /^To/ });
  await expect(to).toHaveAccessibleDescription("This must be between 2 and 10.");
  const body = JSON.parse(sent[0]).schema;
  expect(body.questions[2].scale_labels["2"]).toBe("দুর্বল");
  expect(body.questions[3].visible_when).toEqual({ question: "decision", any_of: ["keep"] });

  await page
    .getByRole("alert")
    .filter({ hasText: "The questions are not valid." })
    .getByRole("button", { name: /between 2 and 10/ })
    .press("Enter");
  await expect(to).toBeFocused();
  await expect(to).toBeInViewport();

  await expectNoSideScroll(page);
  expect((await analyze(page)).violations).toEqual([]);
});

// The shell's header sits in a stacking context of z-index 1, the level MUI gives its floating field labels.
test("field labels scroll under the header, not over it", async ({ page }) => {
  await openBuilder(page, 5);
  await page.getByRole("button", { name: /^Ready-made form/ }).click();
  await page.getByRole("option", { name: keepDrop.title }).click();
  await page.getByRole("button", { name: "Use this form" }).click();
  await expect(page.getByRole("group", { name: "Question 4", exact: true })).toBeAttached();
  const label = page.locator('label[for="schema-title"]');
  await label.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 20));
  const onTop = await label.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return Boolean(document.elementFromPoint(box.x + 8, box.y + box.height / 2)?.closest("header"));
  });
  expect(onTop).toBe(true);
});

test("the empty builder, with the dataset's columns, is axe clean and fits", async ({ page }) => {
  await openBuilder(page, 4);
  await expect(page.getByRole("button", { name: "Use this form" })).toBeVisible();
  await page.getByRole("button", { name: /^Add a dataset column/ }).click();
  await page.getByRole("option", { name: /^url/ }).click();
  await expect(page.getByRole("group", { name: "Field 1", exact: true })).toBeVisible();
  await expectNoSideScroll(page);
  expect((await analyze(page)).violations).toEqual([]);
});

test("an annotator cannot open the builder", async ({ page }) => {
  const { api } = await openBuilder(page, 1);
  await expect(page.getByRole("heading", { level: 1, name: "Not available for your role" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add question" })).toHaveCount(0);
  expect(api.calls.filter((call) => /schema|columns/.test(call.url))).toEqual([]);
});
