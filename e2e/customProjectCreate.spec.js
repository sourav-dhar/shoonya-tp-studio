const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { pwnedAnywhere, countAnywhere } = require("./support/frames");
const { projectOf } = require("./support/lsfFixtures");
const { keepDrop, mockBuilder, useKeepDrop, pressAt } = require("./support/schemaBuilder");

// Creating a project with custom questions (pipeline card P2-2b) on the production build, with a mocked API: the
// create page, the builder, the real Label Studio preview and the request, on the desktop and the 360 px phone.

const DOMAINS = {
  Monolingual: {
    project_types: {
      MonolingualTranscription: {
        project_mode: "Annotation",
        input_dataset: { class: "SentenceText", fields: [] },
        output_dataset: { class: "SentenceText", fields: {} },
      },
    },
  },
  Custom: {
    project_types: {
      CustomAnnotation: {
        project_mode: "Annotation",
        input_dataset: { class: "DocumentRecord", fields: ["language", "fields_json", "external_id"] },
        output_dataset: { class: "DocumentRecord", fields: { annotations: ["answers_json"] } },
      },
    },
  },
};

const HOSTILE = '<img src=x onerror="window.__pwned=1">';

/** The create page of workspace 3. `create(body)` answers POST /projects/. */
async function openCreate(page, { role = 5, create, path = "/#/create-annotation-project/3" } = {}) {
  const mocked = await mockBuilder(page, {
    role,
    fixtures: {
      "GET /projects/types": DOMAINS,
      "GET /projects/language_choices": [["Bengali", "Bengali"], ["Hindi", "Hindi"]],
      "GET /data/instances": [{ instance_id: 7, instance_name: "Web pages" }],
      "POST /data/dataitems/get_data_items": { count: 1, results: [{ id: 1, language: "English", external_id: HOSTILE }] },
      "GET /projects/42": projectOf("CustomAnnotation", { id: 42, title: "Keep or drop the pages", workspace_id: 3 }),
      "GET /workspaces": [{ id: 3, workspace_name: "Field work", is_archived: false }],
    },
  });
  const posted = [];
  await page.route("http://api.test/projects/", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON();
    posted.push(body);
    const answer = create ? create(body) : { status: 201, body: { id: 42 } };
    return route.fulfill({
      status: answer.status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(answer.body),
    });
  });
  await page.goto(path);
  return { ...mocked, posted };
}

/** Opens the list that follows `heading` and takes `option`. */
async function pickAfter(page, heading, option) {
  const list = page.locator(`xpath=//div[normalize-space(text())="${heading}"]/ancestor::div[contains(@class,"MuiGrid-root")][1]/following-sibling::div[.//*[@role="button"]][1]//*[@role="button"]`);
  await expect(page.locator(".MuiPopover-root:not(.MuiModal-hidden)")).toHaveCount(0);
  await pressAt(page, list);
  await page.getByRole("option", { name: option, exact: true }).click();
}

const textBoxAfter = (page, heading) =>
  page.locator(`xpath=//div[normalize-space(text())="${heading}"]/ancestor::div[contains(@class,"MuiGrid-root")][1]/following-sibling::div[1]//input`);

const createButton = (page) => page.getByRole("button", { name: "Create Project" });
const preview = (page) => page.getByRole("region", { name: "Preview (example, not saved)" });

/** Everything up to the form: title, description, the custom type, the dataset, all of its records. */
async function chooseData(page) {
  await textBoxAfter(page, "Title:").fill("Keep or drop the pages");
  await textBoxAfter(page, "Description:").fill("Web text quality");
  await pickAfter(page, "Select a Category to Work in:", "Custom");
  await pickAfter(page, "Select a Project Type:", "CustomAnnotation");
  await pickAfter(page, "Select sources to fetch data from:", "Web pages");
  await page.keyboard.press("Escape");
  await expect(page.locator(".MuiPopover-root:not(.MuiModal-hidden)")).toHaveCount(0);
  await pressAt(page, page.getByRole("button", { name: "Confirm Selections" }));
  await pickAfter(page, "Select Sampling Type:", "Full");
}

/**
 * Waits for the preview to be drawn (on the phone, switches it on first). Do this before pressing anything below it:
 * Label Studio loads after Create turns on and pushes the button down, so a press at the old place reaches nothing.
 */
async function showPreview(page) {
  const toggle = preview(page).getByRole("checkbox", { name: "Show preview" });
  if (page.viewportSize().width < 900) await pressAt(page, toggle);
  await expect(preview(page).locator(".ant-radio-wrapper").first()).toBeVisible();
}

for (const [who, role] of [
  ["an organisation owner", 5],
  ["a workspace manager", 4],
]) {
  test(`${who} creates a keep or drop project from the ready-made form`, async ({ page }) => {
    const { api, sent, posted } = await openCreate(page, { role });
    await chooseData(page);
    await expect(createButton(page)).toBeDisabled();
    await useKeepDrop(page);
    await showPreview(page);
    // the language annotators type in: from the server's list, optional
    await pressAt(page, page.getByRole("button", { name: /Target language \(optional\)/ }));
    await page.getByRole("option", { name: "Bengali", exact: true }).click();
    await expect(page.locator(".MuiPopover-root:not(.MuiModal-hidden)")).toHaveCount(0);
    expect(api.calls.some((call) => call.url.includes("/projects/types/?include_hidden=1"))).toBe(true);
    expect(sent.at(-1).dataset_instance_id).toBe(7);

    // the form annotators will get, and its keys
    await page.getByRole("heading", { name: "Custom questions" }).click();
    await page.keyboard.press("d");
    await expect(preview(page).getByText("Why drop it?")).toBeVisible();

    await expect(createButton(page)).toBeEnabled();
    await pressAt(page, createButton(page));
    await expect(page).toHaveURL(/#\/projects\/42$/);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toEqual({
      title: "Keep or drop the pages",
      description: "Web text quality",
      created_by: 1,
      is_archived: false,
      is_published: false,
      users: [1],
      workspace_id: "3",
      organization_id: 2,
      filter_string: null,
      sampling_mode: "f",
      sampling_parameters_json: {},
      project_type: "CustomAnnotation",
      dataset_id: ["7"],
      variable_parameters: {},
      project_mode: "Annotation",
      required_annotators_per_task: 1,
      project_stage: 1,
      acoustic_enabled_stage: null,
      annotation_schema: keepDrop,
      preset_id: "web_text_keep_drop",
      tgt_language: "Bengali",
    });
  });
}

// The real backend also refuses this role the dataset list, so an Admin does not get this far there; the list is mocked
// to show what the page does with the create route's refusal.
test("the Admin role is told why the server does not create the project", async ({ page }) => {
  const { posted } = await openCreate(page, {
    role: 6,
    create: () => ({ status: 403, body: { message: "You do not have enough permissions to access this view!" } }),
  });
  await chooseData(page);
  await useKeepDrop(page);
  await showPreview(page);
  await expect(createButton(page)).toBeEnabled();
  await pressAt(page, createButton(page));
  await expect(page.getByTestId("custom-create-refusal")).toHaveText(
    "The project was not created. You do not have enough permissions to access this view!"
  );
  await expect(page).toHaveURL(/create-annotation-project\/3$/);
  expect(posted).toHaveLength(1);
});

test("the server's problems on a create are shown beside their controls", async ({ page }) => {
  await openCreate(page, {
    create: () => ({
      status: 400,
      body: { message: "The questions are not valid.", problems: [{ path: "title", message: "This title is taken." }], more: 0 },
    }),
  });
  await chooseData(page);
  await useKeepDrop(page);
  await showPreview(page);
  await expect(createButton(page)).toBeEnabled();
  await pressAt(page, createButton(page));
  await expect(page.getByTestId("custom-create-refusal")).toContainText("The project was not created.");
  await expect(page.getByRole("textbox", { name: /^Form title/ })).toHaveAccessibleDescription("This title is taken.");
});

test("hostile text is text, the page is axe clean and fits", async ({ page }) => {
  await openCreate(page);
  await chooseData(page);
  await useKeepDrop(page);
  await showPreview(page);
  await preview(page).getByRole("textbox", { name: "Sample text (optional)" }).fill(HOSTILE);
  await expect(preview(page).locator(".lsf-richtext__container")).toHaveText(HOSTILE);
  expect(await pwnedAnywhere(page)).toEqual([]);
  expect(await countAnywhere(page, "img[src=x]")).toBe(0);

  // the builder's own part of the page; the older form above it is phase 3's to mend, Label Studio's screen phase 4-5's
  const results = await new AxeBuilder({ page })
    .include('[data-testid="custom-questions"]')
    .exclude('[data-testid="ls-preview"]')
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(results.violations).toEqual([]);
  if (page.viewportSize().width < 900) {
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    const wide = await page.evaluate(
      (limit) =>
        [...document.querySelectorAll('[data-testid="custom-questions"] *')]
          .filter((el) => !el.parentElement.closest("[data-testid='ls-preview']"))
          .filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > limit + 0.5)
          .map((el) => `${el.tagName} ${el.textContent.slice(0, 40)}`),
      width
    );
    expect(wide).toEqual([]);
  }
});

test("the link after an import opens the page with the type and the dataset chosen", async ({ page }) => {
  await openCreate(page, { path: "/#/create-annotation-project/3?dataset=7" });
  await expect(page.getByRole("heading", { name: "Custom questions" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Web pages" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm Selections" })).toBeEnabled();
  await expect(page.getByRole("button", { name: /^Add a dataset column/ })).toBeVisible();
});
