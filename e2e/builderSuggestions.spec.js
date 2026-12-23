// Suggested answers in the form of a running project (card P8-2): the Questions page keeps them, lets the owner set
// them before the first annotation and locks them after it. Desktop and the 360 px phone, with a mocked API.
const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { keepDrop, mockBuilder, expectNoSideScroll, pressAt } = require("./support/schemaBuilder");

const PROJECT = {
  id: 7,
  title: "Keep or drop the pages",
  project_type: "CustomAnnotation",
  is_archived: false,
  datasets: [{ instance_id: 7, instance_name: "Web pages" }],
};

/** The ready-made form with a predicted label beside it, and (`suggested`) the first question reading it. */
function stored(suggested) {
  const schema = JSON.parse(JSON.stringify(keepDrop));
  schema.fields.push({ name: "guess", title: "Predicted label", type: "metadata", source: "predicted_label" });
  if (suggested) schema.questions[0].suggestion_field = "guess";
  return schema;
}

async function openQuestions(page, { annotated, suggested }) {
  await mockBuilder(page, {
    role: 5,
    fixtures: {
      "GET /projects/7": PROJECT,
      "GET /projects/7/schema": {
        active: { version: 1, schema: stored(suggested), created_at: "2026-12-20T10:00:00Z", created_by: { id: 5, username: "owner" } },
        versions: [{ version: 1, created_at: "2026-12-20T10:00:00Z", change_count: 0 }],
        has_annotations: annotated,
      },
    },
  });
  const sent = [];
  await page.route("http://api.test/projects/7/schema/diff/", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    sent.push(route.request().postDataJSON().schema);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        current_version: 1,
        has_annotations: annotated,
        allowed: true,
        changes: [{ kind: "question_changed", path: "questions.decision.suggestion_field", allowed: true, reason: "", warning: "" }],
        usage: {},
        answers: {},
        usage_complete: true,
      }),
    });
  });
  await page.goto("/#/projects/7/questions");
  await expect(page.getByRole("heading", { level: 1, name: "Questions" })).toBeVisible();
  return { sent };
}

const first = (page) => page.getByRole("group", { name: "Question 1", exact: true });
const from = (page) => first(page).getByRole("button", { name: /^Suggested answer from/ });
async function check(page) {
  const results = await new AxeBuilder({ page }).include("main").exclude("[data-testid='ls-preview']").analyze();
  expect(results.violations).toEqual([]);
  await expectNoSideScroll(page);
}

test("the owner sets where a suggestion is read, and is told what will be fixed", async ({ page }, info) => {
  const { sent } = await openQuestions(page, { annotated: false, suggested: false });
  await pressAt(page, from(page));
  await page.getByRole("option", { name: "Predicted label" }).click();
  await expect(first(page)).toContainText("The column holds the code of one answer.");
  await expect(first(page)).toContainText("Once someone has annotated");
  await check(page);
  if (process.env.SHOTS) await first(page).screenshot({ path: `${process.env.SHOTS}/builder-set-${info.project.name}.png` });
  await pressAt(page, page.getByRole("button", { name: "Check changes" }));
  await expect(page.getByRole("list", { name: "Changes" })).toContainText("suggestion changed");
  expect(sent[0].questions[0].suggestion_field).toBe("guess");
});

test("with annotations the suggestion and its answers are locked, with the reason", async ({ page }, info) => {
  await openQuestions(page, { annotated: true, suggested: true });
  await expect(from(page)).toContainText("Predicted label");
  await expect(from(page)).toHaveAccessibleDescription("Locked");
  await expect(first(page)).toContainText("answers are compared with the suggestion that was shown");
  await expect(first(page).getByRole("button", { name: "Add option" })).toBeDisabled();
  await check(page);
  if (process.env.SHOTS) await first(page).screenshot({ path: `${process.env.SHOTS}/builder-locked-${info.project.name}.png` });
});
