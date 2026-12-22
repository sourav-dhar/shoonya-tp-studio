const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");
const { pwnedAnywhere, countAnywhere } = require("./support/frames");

// Import from Hugging Face (pipeline cards P4-3a and P4-3b): source, subset, preview, columns, sample, licence, the
// import with its progress and cancel, on the production build with recorded job states, on the desktop and the 360 px
// phone, without a Content-Security-Policy.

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
  config: "trp_Latn",
  split: "train",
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

const importing = (over) =>
  job({ id: 13, kind: "import", revision_sha: SHA, config: "trp_Latn", split: "train", progress: {}, ...over });

const DONE = importing({
  state: "done",
  options: { row_cap: 1000 },
  progress: {
    requested: 226,
    found: 226,
    fetched: 226,
    accepted: 180,
    filtered: 30,
    already_imported: 10,
    duplicates_exact: 6,
    duplicates_near: 0,
    errors: 0,
  },
});

const LANGUAGES = [
  ["English", "English"],
  ["Bengali", "Bengali"],
  ["Kokborok", "Kokborok"],
];

/** Opens the app with the hub routes answered: `jobs` are the states of each job, one per question. */
async function open(page, { role = 5, path = "/#/datasets/7/import-from-hub", jobs = {}, refuse, listed = [] } = {}) {
  const api = await mockApi(page, {
    fixtures: {
      "GET /users/account/me/fetch": ME(role),
      "GET /workspaces": [{ id: 3, workspace_name: "Field work", is_archived: false }],
      "GET /data/instances/7": DATASET,
      "GET /data/instances/accepted_filetypes": ["csv"],
      "GET /projects/language_choices": LANGUAGES,
    },
  });
  const sent = [];
  const states = {
    11: [job({}), job({ state: "running" }), CHECKED],
    12: [PREVIEWED],
    13: [importing({ state: "running", progress: { accepted: 90, fetched: 120, filtered: 20 } }), DONE],
    ...jobs,
  };
  const made = { inspect: job({}), preview: job({ id: 12, kind: "preview" }), import: importing({}) };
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
      if (pathname.endsWith("/13/cancel/")) return answer(route, 200, importing({ state: "cancel_requested" }));
      if (pathname.endsWith("/cancel/")) return answer(route, 200, job({ state: "cancel_requested" }));
      if (refuse) return answer(route, refuse.status, refuse.body);
      return answer(route, 201, made[request.postDataJSON().kind]);
    }
    if (pathname === "/hub/imports/") return answer(route, 200, { count: listed.length, results: listed });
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
  for (let presses = 0; presses < 90; presses += 1) {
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

/** Checks, chooses trp_Latn and previews, with the keyboard. */
async function toPreview(page) {
  const repo = page.getByRole("textbox", { name: /^Repository/ });
  await repo.fill("HuggingFaceFW/fineweb-2");
  await repo.press("Enter");
  const config = page.getByRole("combobox", { name: "Config" });
  await expect(config).toBeVisible({ timeout: 20000 });
  await config.fill("trp");
  await config.press("ArrowDown");
  await config.press("Enter");
  await page.getByRole("button", { name: "Preview the first rows" }).press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: "4. Columns" })).toBeVisible({ timeout: 20000 });
}

/** Opens a select with the keyboard and takes the option. */
async function pick(page, select, option) {
  await tabTo(page, select);
  await page.keyboard.press("Enter");
  const wanted = page.getByRole("option", { name: option, exact: true });
  await expect(wanted).toBeVisible();
  await wanted.press("Enter");
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

test("map the columns, sample, acknowledge the licence and import, with the keyboard alone", async ({ page }) => {
  const { sent } = await open(page, { jobs: { 11: [CHECKED] } });
  await toPreview(page);
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);

  const start = page.getByRole("button", { name: "Start the import" });
  await expect(start).toBeDisabled();
  await pick(page, page.getByRole("button", { name: /Language of the records/ }), "Kokborok");
  await tabTo(page, page.getByRole("textbox", { name: /^Rows at most/ }));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("200");
  await tabTo(page, page.getByRole("button", { name: "Add a filter" }));
  await page.keyboard.press("Enter");
  await pick(page, page.getByRole("button", { name: /Filter 1 column/ }), "language_score");
  await tabTo(page, page.getByRole("textbox", { name: /Filter 1 value/ }));
  await page.keyboard.type("0.9");
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);

  await tabTo(page, page.getByRole("checkbox", { name: /I have checked the licence/ }));
  await page.keyboard.press("Space");
  await expect(start).toBeEnabled();
  await tabTo(page, start);
  await page.keyboard.press("Enter");

  await expect(page.getByRole("button", { name: "Cancel the import" })).toBeVisible();
  await expect(page.getByText("Importing.", { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("progressbar")).toBeVisible();
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
  await expect(page.getByText("The import is finished.")).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("Already imported before")).toBeVisible();

  const body = sent[sent.length - 1].body;
  expect(body.options.seed).toEqual(expect.any(Number));
  expect(body).toEqual({
    dataset_instance_id: 7,
    kind: "import",
    repo_id: "HuggingFaceFW/fineweb-2",
    revision: SHA,
    config: "trp_Latn",
    split: "train",
    mapping: {
      // JSON.parse, so that `__proto__` is a key of the expected object as well
      columns: JSON.parse(
        `{"text":"text","__proto__":"proto","${PAYLOAD}":"img_src_x_onerror_window_pwned_1","language_score":"language_score"}`
      ),
      text_column: "text",
      language: "Kokborok",
    },
    options: {
      row_cap: 200,
      mode: "spread",
      seed: body.options.seed,
      filters: [{ column: "language_score", op: "min", value: 0.9 }],
      dedupe: { exact: true, near: false },
      license_acknowledged: true,
    },
  });

  await expect(page.getByRole("link", { name: "Create a project from this dataset" })).toHaveAttribute(
    "href",
    "#/create-annotation-project/3?dataset=7"
  );
  expect(await pwnedAnywhere(page)).toEqual([]);
  expect(await countAnywhere(page, "main img, main script, main iframe, main [onerror]")).toBe(0);
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
});

test("an import that is running when the page opens can be cancelled", async ({ page }) => {
  const running = importing({ state: "running", progress: { accepted: 40, fetched: 60 } });
  const { sent } = await open(page, {
    listed: [running],
    jobs: { 13: [importing({ state: "cancel_requested", progress: { accepted: 41 } })] },
  });
  await expect(page.getByRole("heading", { level: 2, name: "Import in progress" })).toBeVisible();
  // what it reads is said before it can be cancelled: it may be a colleague's
  const region = page.getByRole("region", { name: "Import in progress" });
  await expect(region.getByText("HuggingFaceFW/fineweb-2: trp_Latn, train")).toBeVisible();
  const cancel = page.getByRole("button", { name: "Cancel the import" });
  await cancel.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Cancelling the import/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Import in progress" })).toBeFocused();
  expect(sent.map((call) => call.path)).toEqual(["/hub/imports/13/cancel/"]);
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
});

test("a dataset of another type can be copied into a document dataset", async ({ page }) => {
  const { sent } = await open(page, { path: "/#/datasets/8/datasetsetting" });
  await page.route(/api\.test\/data\/instances\/8(\/|$)/, (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    const copy = request.method() === "POST";
    if (copy) sent.push({ path: new URL(request.url()).pathname, body: request.postDataJSON() });
    return route.fulfill({
      status: copy ? 201 : 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(
        copy
          ? { message: "Copying SentenceText data to the new Dataset Instance: Old (documents)", instance_id: 31 }
          : { instance_id: 8, instance_name: "Old", dataset_type: "SentenceText" }
      ),
    });
  });
  await page.reload();
  await page.getByRole("tab", { name: "Advanced" }).click();
  const button = page.getByRole("button", { name: "Copy into a document dataset" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: /Name of the new dataset/ })).toHaveValue("Old (documents)");
  // the dialog fades in: colours are measured once it is there
  await expect(page.locator(".MuiDialog-container")).toHaveCSS("opacity", "1");
  expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual([]);
  await tabTo(page, page.getByRole("button", { name: "Copy", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Open the new dataset" })).toBeVisible();
  expect(sent).toEqual([
    { path: "/data/instances/8/copy_to_document_records/", body: { instance_name: "Old (documents)" } },
  ]);
});
