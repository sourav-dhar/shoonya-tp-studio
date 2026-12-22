const http = require("node:http");
const fs = require("node:fs");
const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");

// Downloading and exporting the answers of a project with custom questions (pipeline card P3-5a), on the production
// build with a mocked API: desktop and the 360 px phone.

const ME = (role) => ({
  id: 1,
  email: `role${role}@preview.shoonya.invalid`,
  username: `role${role}`,
  role,
  organization: { id: 2, title: "Main" },
});
const project = (over) => ({
  id: 9,
  title: "Keep or drop",
  project_type: "CustomAnnotation",
  project_stage: 1,
  project_mode: "Annotation",
  sampling_mode: "f",
  is_archived: false,
  datasets: [{ instance_id: 7, instance_name: "Kokborok web text" }],
  annotators: [],
  annotation_reviewers: [],
  review_supercheckers: [],
  ...over,
});

const JSONL = '{"task_id":1,"answers":{"keep":"রাখুন 🙂"}}\n{"task_id":2,"answers":{"keep":"drop"}}\n';
const NAME = "project-9-answers-2026-12-23-10-00.jsonl";
const HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers":
    "Content-Disposition, X-Export-Rows, X-Export-Without-Final-Answer, X-Export-Withdrawn, X-Export-Without-Record",
  "content-type": "application/x-ndjson",
  "content-disposition": `attachment; filename="${NAME}"`,
  "x-export-rows": "2",
  "x-export-without-final-answer": "3",
  "x-export-withdrawn": "1",
  "x-export-without-record": "0",
};

const DOWNLOADS = "http://api.test/projects/9/download/**";

/** Opens the Advanced tab of project 9 and returns what was asked of the download route. */
async function open(page, { role = 5, details = project(), download } = {}) {
  await mockApi(page, {
    fixtures: {
      "GET /users/account/me/fetch": ME(role),
      "GET /projects/9": details,
      "POST /projects/9/project_export/": {
        exported: 14,
        without_final_answer: 3,
        withdrawn: 0,
        without_record: 0,
        message: "Project Export Started. 3 finished tasks have no final answer and are left out.",
      },
    },
  });
  const asked = [];
  await page.route(DOWNLOADS, (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    asked.push(route.request().url());
    return download ? download(route) : route.fulfill({ status: 200, headers: HEADERS, body: JSONL });
  });
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "role@preview.shoonya.invalid");
  });
  await page.goto("/#/projects/9/projectsetting");
  const tab = page.getByRole("tab", { name: "Advanced" });
  await tab.focus();
  await page.keyboard.press("Enter");
  return asked;
}

const panel = (page) => page.getByRole("region", { name: "Download answers" });
const jsonl = (page) => panel(page).getByRole("button", { name: "Download JSONL" });

// Keyboard, not the mouse: on the phone the app bar makes the page wider than 360 px (K-112) and a click's hit test
// misses.
async function press(page, locator) {
  await locator.focus();
  await page.keyboard.press("Enter");
}

/** A server that answers the download for real, in chunks, and either ends it or drops the line halfway. */
async function streamingServer(cut) {
  const server = http.createServer((request, response) => {
    if (request.method === "OPTIONS") {
      response.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*" });
      return response.end();
    }
    response.writeHead(200, HEADERS);
    const [first, second] = JSONL.split(/(?<=\n)/);
    response.write(first, () => {
      // the first line is whole, so only the unfinished transfer can tell
      if (cut) setTimeout(() => response.socket.destroy(), 50);
      else response.end(second);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}/download` };
}

test("an owner downloads the answers from the keyboard and reads what was left out", async ({ page }) => {
  const asked = await open(page);
  await expect(panel(page)).toBeVisible();
  await expect(page.getByText("Download Project")).toHaveCount(0);
  await expect(page.getByText("Email Project Data")).toHaveCount(0);

  await jsonl(page).focus();
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);

  expect(download.suggestedFilename()).toBe(NAME);
  expect(fs.readFileSync(await download.path(), "utf8")).toBe(JSONL);
  expect(asked).toEqual(["http://api.test/projects/9/download/?export_type=JSONL"]);
  await expect(panel(page).getByRole("status")).toContainText(`Saved ${NAME} with 2 rows`);
  await expect(panel(page).getByRole("list").getByRole("listitem")).toHaveText([
    "3 finished tasks with no final answer",
    "1 task of a withdrawn record",
  ]);
  await expect(jsonl(page)).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(panel(page).getByRole("button", { name: "Download CSV" })).toBeFocused();

  const axe = await new AxeBuilder({ page }).include('[aria-labelledby="download-answers-title"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations).toEqual([]);
  // Nothing in the panel is wider than the column it sits in. The column itself is wider than 360 px on the phone, for
  // every project type: that is the tab's own layout.
  const wide = await panel(page).evaluate((section) => {
    const limit = section.parentElement.getBoundingClientRect().right;
    return [section, ...section.querySelectorAll("*")]
      .filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > limit + 0.5)
      .map((el) => `${el.tagName} ${el.textContent.slice(0, 40)}`);
  });
  expect(wide).toEqual([]);
});

test("a stream that the server leaves unfinished is not saved", async ({ page }) => {
  const { server, url } = await streamingServer(true);
  try {
    await open(page, { download: (route) => route.continue({ url }) });
    const saved = [];
    page.on("download", (download) => saved.push(download));
    await press(page, jsonl(page));

    await expect(panel(page).getByRole("alert")).toHaveText("The download was cut short, so nothing was saved. Try again.");
    expect(saved).toHaveLength(0);
  } finally {
    server.close();
  }
});

test("the same stream, ended properly, is saved", async ({ page }) => {
  const { server, url } = await streamingServer(false);
  try {
    await open(page, { download: (route) => route.continue({ url }) });
    const [download] = await Promise.all([page.waitForEvent("download"), press(page, jsonl(page))]);
    expect(fs.readFileSync(await download.path(), "utf8")).toBe(JSONL);
  } finally {
    server.close();
  }
});

test("a file that arrives with fewer rows than the server counted is not saved", async ({ page }) => {
  await open(page, {
    download: (route) => route.fulfill({ status: 200, headers: { ...HEADERS, "x-export-rows": "5" }, body: JSONL }),
  });
  const saved = [];
  page.on("download", (download) => saved.push(download));
  await press(page, jsonl(page));

  await expect(panel(page).getByRole("alert")).toContainText("holds 2 of the 5 rows the server counted");
  expect(saved).toHaveLength(0);
});

test("with nothing finished the server's sentence is shown", async ({ page }) => {
  const message = "No finished task with a final answer to download. 2 tasks of withdrawn records are left out.";
  await open(page, {
    download: (route) =>
      route.fulfill({
        status: 404,
        headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
        body: JSON.stringify({ rows: 0, without_final_answer: 0, withdrawn: 2, without_record: 0, message }),
      }),
  });
  await press(page, jsonl(page));
  await expect(panel(page).getByRole("alert")).toHaveText(message);
});

test("the export into the dataset says what it left out", async ({ page }) => {
  await open(page);
  await press(page, page.getByRole("button", { name: "Export Project into Dataset" }));

  const status = page.getByRole("status").filter({ hasText: "Project Export Started." });
  await expect(status).toContainText("3 finished tasks have no final answer and are left out.");
  await expect(status).toContainText("Tasks being written to the dataset: 14.");
});

test("a manager sees the buttons switched off and why", async ({ page }) => {
  await open(page, { role: 4 });
  await expect(jsonl(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export Project into Dataset" })).toBeDisabled();
  await expect(panel(page)).toContainText("Only the organisation's owner and admins");
});

test("a project of a fixed type keeps its menus", async ({ page }) => {
  await open(page, { details: project({ project_type: "MonolingualTranslation" }) });
  await expect(page.getByText("Download Project")).toBeVisible();
  await expect(page.getByText("Email Project Data")).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});
