const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { keepDrop, mockBuilder, expectNoSideScroll, pressAt } = require("./support/schemaBuilder");

// The "Questions" page of a running custom project (pipeline card P2-3) on the production build, with a mocked API:
// the desktop and the 360 px phone. The answers have the shapes of backend projects/schema_views.py.

const PROJECT = {
  id: 7,
  title: "Keep or drop the pages",
  project_type: "CustomAnnotation",
  is_archived: false,
  datasets: [{ instance_id: 7, instance_name: "Web pages" }],
};

const version = (number, changes) => ({ version: number, created_at: "2026-12-20T10:00:00Z", change_count: changes });

/** The stored form as the server gives it: the ready-made one, with one option that was removed earlier. */
const stored = () => {
  const schema = JSON.parse(JSON.stringify(keepDrop));
  schema.questions[1].options.push({ code: "old_reason", label: "An old reason", deprecated: true });
  return schema;
};

const DEPRECATION =
  "Answers given before keep it, also when an annotation is saved again. It is no longer shown, so it cannot be chosen or taken out, and it cannot be put back.";

/** `refuse` adds a change the server does not allow to the dry run. */
async function openQuestions(page, { refuse = false, path = "/#/projects/7/questions", role = 5 } = {}) {
  const state = { published: false, schema: stored() };
  const answer = () => ({
    active: { version: state.published ? 2 : 1, schema: state.schema, created_at: "2026-12-20T10:00:00Z", created_by: { id: 5, username: "owner" } },
    versions: state.published ? [version(1, 0), version(2, 2)] : [version(1, 0)],
    has_annotations: true,
  });
  const mocked = await mockBuilder(page, {
    role,
    fixtures: {
      "GET /projects/7": PROJECT,
      "GET /projects/7/schema": answer,
    },
  });
  const posted = { diff: [], publish: [] };
  const json = (route, status, body) =>
    route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  await page.route("http://api.test/projects/7/schema/diff/", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted.diff.push(route.request().postDataJSON());
    const changes = [
      { kind: "question_changed", path: "questions.decision.title", allowed: true, reason: "", warning: "Answers given before were given to the old wording." },
      { kind: "option_added", path: "questions.drop_reasons.options.machine_translation", allowed: true, reason: "", warning: "" },
      { kind: "option_deprecated", path: "questions.drop_reasons.options.adult", allowed: true, reason: "", warning: DEPRECATION },
    ];
    if (refuse) {
      changes.push({ kind: "question_changed", path: "questions.quality.widget", allowed: false, reason: "A rating cannot change between a scale and stars once there are annotations.", warning: "" });
    }
    return json(route, 200, {
      current_version: 1,
      has_annotations: true,
      allowed: !refuse,
      changes,
      usage: { decision: { keep: 9, drop: 3 }, drop_reasons: { adult: 12 } },
      answers: { decision: 12 },
      usage_complete: true,
    });
  });
  await page.route("http://api.test/projects/7/schema/", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posted.publish.push(route.request().postDataJSON());
    state.published = true;
    state.schema = route.request().postDataJSON().schema;
    return json(route, 201, { version: 2 });
  });
  await page.goto(path);
  return { ...mocked, posted };
}

const main = (page) => page.getByRole("main");
const group = (page, name) => page.getByRole("group", { name, exact: true });
const check = (page) => page.getByRole("button", { name: "Check changes" });
const publish = (page, number = 2) => page.getByRole("button", { name: `Publish version ${number}` });
const changes = (page) => page.getByRole("list", { name: "Changes" });

async function axe(page) {
  const results = await new AxeBuilder({ page }).include("main").exclude("[data-testid='ls-preview']").analyze();
  expect(results.violations).toEqual([]);
}

/** Changes a label and adds "Machine translation" to "Why drop it?", and removes "Adult content". */
async function edit(page) {
  const question = group(page, "Question 1");
  await question.getByRole("textbox", { name: "Question" }).fill("Keep this page?");
  const reasons = group(page, "Question 2");
  await pressAt(page, reasons.getByRole("button", { name: "Add option" }));
  await group(page, "Option 11").getByRole("textbox", { name: "Label" }).fill("Machine translation");
  await pressAt(page, group(page, "Option 6").getByRole("button", { name: "Remove option 6" }));
}

test("the owner changes a label, adds an option, checks and publishes", async ({ page }) => {
  const { posted, api } = await openQuestions(page);
  await expect(page.getByRole("heading", { level: 1, name: "Questions" })).toBeVisible();
  await expect(main(page)).toContainText("This project has annotations");
  await expect(group(page, "Question 1").getByRole("textbox", { name: "Name" })).toHaveAttribute("readonly", "");
  await expect(page.locator("input[value='An old reason']")).toHaveCount(0);
  await expect(publish(page)).toBeDisabled();
  await axe(page);
  await expectNoSideScroll(page);

  await edit(page);
  await pressAt(page, check(page));
  await expect(changes(page)).toContainText("New option “Machine translation” in “Why drop it?”");
  await expect(changes(page)).toContainText("12 annotations use this option.");
  await expect(changes(page)).toContainText("it cannot be put back");
  await axe(page);
  await expectNoSideScroll(page);

  await pressAt(page, publish(page));
  await expect(page.getByRole("dialog")).toContainText("cannot be put back");
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Version 2 is published.")).toBeVisible();
  await expect(publish(page, 3)).toBeDisabled();
  await expect(page.getByRole("region", { name: "History" })).toContainText("Version 2 (in use)");

  expect(posted.publish).toHaveLength(1);
  expect(posted.publish[0].expected_version).toBe(1);
  expect(posted.publish[0].schema).toEqual(posted.diff[0].schema);
  const reasons = posted.publish[0].schema.questions[1].options.map((o) => o.code);
  expect(reasons).toContain("machine_translation");
  expect(reasons).not.toContain("adult");
  expect(reasons).not.toContain("old_reason");
  expect(api.calls.filter((call) => call.url.includes("/schema/preview")).every((c) => c.method !== "PUT")).toBe(true);
  await axe(page);
  await expectNoSideScroll(page);
});

test("a refused change keeps Publish off and says why", async ({ page }) => {
  const { posted } = await openQuestions(page, { refuse: true });
  await edit(page);
  await pressAt(page, check(page));
  await expect(changes(page).getByRole("listitem").first()).toContainText("Refused");
  await expect(main(page)).toContainText("1 of 4 changes is refused.");
  await expect(publish(page)).toBeDisabled();
  expect(posted.publish).toHaveLength(0);
  await axe(page);
  await expectNoSideScroll(page);
});

test("an annotator is told the page is not for their role, and nothing is asked for", async ({ page }) => {
  const { api } = await openQuestions(page, { role: 1 });
  await expect(page.getByText("Not available for your role")).toBeVisible();
  expect(api.calls.filter((call) => call.url.includes("/projects/7"))).toEqual([]);
});
