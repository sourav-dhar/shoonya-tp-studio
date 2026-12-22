const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");
const { pwnedAnywhere, countAnywhere } = require("./support/frames");

// Import from Hugging Face, the first screens (pipeline card P4-3a): source, subset and preview, on the production
// build with recorded job states, on the desktop and the 360 px phone, without a Content-Security-Policy.

const SHA = "0123456789abcdef0123456789abcdef01234567";
const ME = (role) => ({
  id: 1,
  email: `role${role}@preview.shoonya.invalid`,
  username: `role${role}`,
  role,
  organization: { id: 2, title: "Main" },
});
const DATASET = { instance_id: 7, instance_name: "Kokborok web text", dataset_type: "DocumentRecord" };
const PAYLOAD = "<img src=x onerror=window.__pwned=1>";

const job = (over) => ({
  id: 11,
  kind: "inspect",
  state: "queued",
  dataset_instance_id: 7,
  repo_id: "HuggingFaceFW/fineweb-2",
  revision_sha: "",
  error_message: "",
  inspect: null,
  preview: null,
  ...over,
});

const CHECKED = job({
  state: "done",
  revision_sha: SHA,
  inspect: {
    revision_sha: SHA,
    private: false,
    gated: false,
    license: "odc-by",
    viewer: true,
    splits: [
      { config: "ben_Beng", split: "train", num_rows: 1200000, partial: true, estimated_num_rows: 15244820 },
      { config: "trp_Latn", split: "train", num_rows: 226 },
    ],
  },
});

const PREVIEWED = job({
  id: 12,
  kind: "preview",
  state: "done",
  revision_sha: SHA,
  preview: {
    columns: [
      { name: "text", type: "string" },
      { name: "__proto__", type: "string" },
      { name: PAYLOAD, type: "string" },
      { name: "language_score", type: "float64" },
    ],
    // JSON text, so that `__proto__` is a key as in a real answer
    rows: JSON.parse(
      `[{"text":"${PAYLOAD} <a href=javascript:window.__pwned=1>click</a> <script>window.__pwned=1</script>",` +
        `"__proto__":"a value named proto","${PAYLOAD}":"https://example.invalid/${"long".repeat(60)}","language_score":0.97},` +
        `{"text":"${"বাংলা লেখা ".repeat(60)}","__proto__":null,"${PAYLOAD}":"","language_score":0.5}]`
    ),
  },
});

/** Opens the app with the hub routes answered: `jobs` are the states of each job, one per question. */
async function open(page, { role = 5, path = "/#/datasets/7/import-from-hub", jobs = {}, refuse } = {}) {
  const api = await mockApi(page, {
    fixtures: {
      "GET /users/account/me/fetch": ME(role),
      "GET /data/instances/7": DATASET,
      "GET /data/instances/accepted_filetypes": ["csv"],
    },
  });
  const sent = [];
  const states = { 11: [job({}), job({ state: "running" }), CHECKED], 12: [PREVIEWED], ...jobs };
  const answer = (route, status, body) =>
    route.fulfill({
      status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(body),
    });
  await page.route("http://api.test/hub/**", (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() === "OPTIONS") return route.fallback();
    if (request.method() === "POST") {
      sent.push({ path: pathname, body: request.postDataJSON() });
      if (pathname.endsWith("/cancel/")) return answer(route, 200, job({ state: "cancel_requested" }));
      if (refuse) return answer(route, refuse.status, refuse.body);
      return answer(route, 201, request.postDataJSON().kind === "inspect" ? job({}) : job({ id: 12, kind: "preview" }));
    }
    const list = states[pathname.match(/(\d+)\/$/)[1]];
    return answer(route, 200, list.length > 1 ? list.shift() : list[0]);
  });
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "role@preview.shoonya.invalid");
    localStorage.setItem("DataitemsList", "[]");
    localStorage.setItem("Dataitem", "{}");
  });
  await page.goto(path);
  return { api, sent };
}

// The signed-in mobile app bar is wider than 360 px today (K-112), so the screen's own content is measured. What a
// scroll region holds is allowed to be wider than the region.
async function expectNoSideScroll(page) {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const wide = await page.evaluate(
    (limit) =>
      [...document.querySelectorAll("main, main *")]
        .filter((el) => !el.parentElement.closest('[role="region"]'))
        .filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > limit + 0.5)
        .map((el) => `${el.tagName} ${el.textContent.slice(0, 40)}`),
    width
  );
  expect(wide).toEqual([]);
}

const analyze = async (page) =>
  (await new AxeBuilder({ page }).exclude("header").withTags(["wcag2a", "wcag2aa"]).analyze()).violations;

/** Tabs forward until `target` has the focus: the order of the page, without a mouse. */
async function tabTo(page, target) {
  for (let presses = 0; presses < 40; presses += 1) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("the keyboard does not reach the control");
}

test("check, choose a subset and preview, with the keyboard alone", async ({ page }) => {
  const { sent } = await open(page);
  await expect(page.getByRole("heading", { level: 1, name: "Import from Hugging Face" })).toBeVisible();
  expect(await analyze(page)).toEqual([]);

  await tabTo(page, page.getByRole("textbox", { name: /^Repository/ }));
  await page.keyboard.type("HuggingFaceFW/fineweb-2");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Cancel the check" })).toBeVisible();
  expect(await analyze(page)).toEqual([]);
  await expect(page.getByRole("heading", { level: 2, name: "2. Subset" })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("odc-by")).toBeVisible();

  const config = page.getByRole("combobox", { name: "Config" });
  await tabTo(page, config);
  await page.keyboard.type("trp");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByText("226 rows.")).toBeVisible();
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);

  await tabTo(page, page.getByRole("button", { name: "Preview the first rows" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: "3. Preview" })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("a value named proto")).toBeVisible();

  expect(sent).toEqual([
    { path: "/hub/imports/", body: { dataset_instance_id: 7, kind: "inspect", repo_id: "HuggingFaceFW/fineweb-2" } },
    {
      path: "/hub/imports/",
      body: {
        dataset_instance_id: 7,
        kind: "preview",
        repo_id: "HuggingFaceFW/fineweb-2",
        revision: SHA,
        config: "trp_Latn",
        split: "train",
      },
    },
  ]);

  await tabTo(page, page.getByRole("button", { name: /^Show more: row 1,/ }).first());
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /^Show less: row 1,/ })).toBeFocused();

  // what the stranger wrote is text and nothing else
  expect(await pwnedAnywhere(page)).toEqual([]);
  expect(await countAnywhere(page, "main img, main a, main script, main iframe, main [onerror]")).toBe(0);
  await expect(page.getByText("<script>window.__pwned=1</script>").first()).toBeVisible();
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
});

test("cancel a check that is running", async ({ page }) => {
  const { sent } = await open(page, { jobs: { 11: [job({ state: "running" })] } });
  await page.getByRole("textbox", { name: /^Repository/ }).fill("HuggingFaceFW/fineweb-2");
  await page.getByRole("textbox", { name: /^Repository/ }).press("Enter");
  const cancel = page.getByRole("button", { name: "Cancel the check" });
  await cancel.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Cancelling the check.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeFocused();
  expect(sent[1].path).toBe("/hub/imports/11/cancel/");
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
});

test("an import that is not switched on says so", async ({ page }) => {
  await open(page, { refuse: { status: 503, body: { message: "The job could not be started. Try again later." } } });
  await page.getByRole("textbox", { name: /^Repository/ }).fill("a/b");
  await page.getByRole("textbox", { name: /^Repository/ }).press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "is not switched on" })).toBeVisible();
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
});

test("the dataset's settings lead to the import", async ({ page }) => {
  await open(page, { path: "/#/datasets/7/datasetsetting" });
  await page.getByRole("tab", { name: "Advanced" }).click();
  const button = page.getByRole("button", { name: "Import from Hugging Face" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Import from Hugging Face" })).toBeVisible();
  await expect(page.getByText("Kokborok web text")).toBeVisible();
});

test("a manager cannot open the import", async ({ page }) => {
  const { api } = await open(page, { role: 4 });
  await expect(page.getByRole("heading", { level: 1, name: "Not available for your role" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: /^Repository/ })).toHaveCount(0);
  expect(api.calls.filter((call) => /hub|instances\/7/.test(call.url))).toEqual([]);
});
