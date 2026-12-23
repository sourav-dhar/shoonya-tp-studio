const fs = require("node:fs");
const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");
const stats = require("../src/ui/pages/container/AnnotationSchema/__fixtures__/stats.json");
const schema = require("../src/ui/pages/container/AnnotationSchema/__fixtures__/presets/web_text_keep_drop.json");

// The "Answers" page of a project with custom questions (pipeline card P3-5b), on the production build with a mocked
// API: desktop and the 360 px phone.

const ME = (role) => ({
  id: 1,
  email: `role${role}@preview.shoonya.invalid`,
  username: `role${role}`,
  role,
  organization: { id: 2, title: "Main" },
});
const PROJECT = {
  id: 9,
  title: "Keep or drop: Kokborok web text",
  project_type: "CustomAnnotation",
  project_stage: 1,
  project_mode: "Annotation",
  is_archived: false,
  datasets: [{ instance_id: 7, instance_name: "Kokborok web text" }],
  annotators: [],
  annotation_reviewers: [],
  review_supercheckers: [],
};
const CSV = "task_id,answers.decision\r\n1,keep\r\n";
// The list of card P8-4, two pages, with a long title as a person could write one.
const LONG = "Is this document about agriculture, fishing or forestry in any part of the state?";
const QUESTIONS = [
  { name: "decision", title: "Keep this document?" },
  { name: "drop_reasons", title: LONG },
];
const PAGES = {
  0: {
    schema_version: 2,
    questions: QUESTIONS,
    tasks: [
      { task_id: 104233, annotations: 2, questions: ["decision", "drop_reasons"] },
      { task_id: 104240, annotations: 3, questions: ["drop_reasons"] },
    ],
    checked: 120,
    next: 104240,
  },
  104240: {
    schema_version: 2,
    questions: QUESTIONS,
    tasks: [{ task_id: 104301, annotations: 2, questions: ["decision"] }],
    checked: 30,
    next: null,
  },
};

async function open(page, { role = 5, path = "/#/projects/9/answers", answer } = {}) {
  await mockApi(page, {
    fixtures: {
      "GET /users/account/me/fetch": ME(role),
      "GET /projects/9": PROJECT,
      "GET /projects/9/schema/": { active: { version: 2, schema } },
      "GET /projects/9/schema/stats/": answer || stats,
      "GET /projects/9/schema/disagreements/": (request) =>
        PAGES[new URL(request.url()).searchParams.get("after")],
    },
  });
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "role@preview.shoonya.invalid");
  });
  await page.goto(path);
}

const card = (page, title) => page.getByRole("region", { name: title });

/** Elements of the page's main that reach past the window. */
const tooWide = (page) =>
  page.locator("main").evaluate((main) =>
    [main, ...main.querySelectorAll("*")]
      .filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > window.innerWidth + 0.5)
      .map((el) => `${el.tagName} ${el.textContent.slice(0, 40)}`)
  );

test("the figures are on the page, axe finds nothing and nothing is wider than the window", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await open(page);

  const decision = card(page, "Keep this document?");
  await expect(decision).toContainText("alpha 0.82 on 214 tasks: good agreement");
  await expect(decision.getByRole("row", { name: /^Keep/ })).toContainText("Green");
  await expect(card(page, "Corrected text")).toContainText("Not shown: fewer than 30 tasks");

  // the bar's length is the share
  const widths = await decision.getByTestId("bar").evaluateAll((bars) =>
    bars.map((bar) => bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width)
  );
  expect(widths[0]).toBeCloseTo(300 / 428, 2);
  expect(widths[1]).toBeCloseTo(128 / 428, 2);

  const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);
  expect(await tooWide(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("the tasks where annotators disagree: pages, links, and back to the page left", async ({ page }) => {
  await open(page);
  const list = page.getByRole("region", { name: "Tasks where annotators disagree" });
  await expect(list.getByRole("link")).toHaveText(["Task 104233", "Task 104240"]);
  await expect(list.getByRole("row", { name: /Task 104233/ })).toContainText(LONG);
  expect(await tooWide(page)).toEqual([]);

  const next = list.getByRole("button", { name: "Next page" });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(list.getByRole("link")).toHaveText(["Task 104301"]);
  await expect(list.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(list.getByRole("button", { name: "Previous page" })).toBeVisible();
  await expect(next).toHaveCount(0);

  const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);
  expect(await tooWide(page)).toEqual([]);

  await list.getByRole("link", { name: "Task 104301" }).click();
  await expect(page).toHaveURL(/#\/projects\/9\/Alltask\/104301$/);
  await page.goBack();
  await expect(list.getByRole("link")).toHaveText(["Task 104301"]);
  await expect(list).toContainText("Page 2");
});

test("the keyboard reaches both download buttons, and CSV saves the file", async ({ page }) => {
  await open(page);
  const asked = [];
  await page.route("http://api.test/projects/9/download/**", (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    asked.push(route.request().url());
    return route.fulfill({
      status: 200,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "Content-Disposition, X-Export-Rows",
        "content-type": "text/csv",
        "content-disposition": 'attachment; filename="answers.csv"',
        "x-export-rows": "1",
      },
      body: CSV,
    });
  });
  const jsonl = page.getByRole("button", { name: "Download JSONL" });
  const csv = page.getByRole("button", { name: "Download CSV" });
  await expect(csv).toBeVisible();

  for (let i = 0; i < 40 && !(await jsonl.evaluate((el) => el === document.activeElement)); i += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(jsonl).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(csv).toBeFocused();

  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);
  expect(fs.readFileSync(await download.path(), "utf8")).toBe(CSV);
  expect(asked).toEqual(["http://api.test/projects/9/download/?export_type=CSV"]);
});

test("the project page links to it", async ({ page }) => {
  await open(page, { path: "/#/projects/9" });
  const link = page.getByRole("link", { name: "Answers" });
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Answers" })).toBeVisible();
  await expect(card(page, "Keep this document?")).toBeVisible();
});

test("an annotator who types the address is not let in", async ({ page }) => {
  await open(page, { role: 1 });
  await expect(page.getByText("Not available for your role")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Answers" })).toHaveCount(0);
});

test("a refused request is explained", async ({ page }) => {
  await open(page);
  await page.route("http://api.test/projects/9/schema/stats/", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fallback()
      : route.fulfill({
          status: 429,
          headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
          body: "{}",
        })
  );
  await page.reload();
  await expect(page.getByRole("alert")).toHaveText("Too many requests for these figures. Wait a minute, then try again.");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
