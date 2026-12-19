const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");

// The route guard (D3), the 404 page and the error pages, in a real browser: desktop and mobile projects.
// The guard is a convenience: it shows "Not available for your role" instead of a page that would only show errors.
// The backend enforces access (the real-backend spec arrives with 3.0-5b).

const ME_BY_ROLE = (role) => ({
  id: 1,
  email: `role${role}@preview.shoonya.invalid`,
  username: `role${role}`,
  role,
  organization: { id: 2, title: "Main" },
});

async function signIn(page, role) {
  await mockApi(page, { fixtures: { "GET /users/account/me/fetch": ME_BY_ROLE(role) } });
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "role@preview.shoonya.invalid");
  });
}

// The error pages are checked without the app bar: the mobile bar's menu button has no accessible name and the bar
// overflows at 360 px today (K-112); 3a-3b and 3a-4 restyle and fix the shell.
const analyze = (page) => new AxeBuilder({ page }).exclude("header").withTags(["wcag2a", "wcag2aa"]).analyze();

// At 360 px the error page's own content (heading, sentence, links) must fit the screen. The page as a whole is not
// measured: the signed-in mobile app bar is 401 px wide on every signed-in page today (K-112, fixed by 3a-4.2).
async function expectNoSideScroll(page, testInfo) {
  if (testInfo.project.name !== "mobile") return;
  const rights = await page.evaluate(() =>
    [...document.querySelectorAll("h1, h1 ~ p, h1 ~ div a, h1 ~ div button")].map((e) => e.getBoundingClientRect().right)
  );
  expect(rights.length).toBeGreaterThan(0);
  for (const right of rights) expect(right).toBeLessThanOrEqual(360);
}

const NOT_AVAILABLE = { level: 1, name: "Not available for your role" };

test("role 1 on /admin sees Not available for your role", async ({ page }, testInfo) => {
  await signIn(page, 1);
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toBeVisible();
  await expect(page.getByRole("tab", { name: "Task Details" })).toHaveCount(0);
  const back = page.getByRole("link", { name: "Go to your projects" });
  await expect(back).toHaveAttribute("href", "#/projects");
  if (testInfo.project.name === "desktop") {
    await expect(page.getByRole("link", { name: "Projects", exact: true })).toBeVisible();
  }
  await expectNoSideScroll(page, testInfo);
  expect((await analyze(page)).violations).toEqual([]);
  await back.click();
  await expect(page).toHaveURL(/#\/projects$/);
});

test("role 6 on /admin sees the dashboard tabs", async ({ page }) => {
  await signIn(page, 6);
  await page.goto("/#/admin");
  await expect(page.getByRole("tab", { name: "Task Details" })).toBeVisible();
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toHaveCount(0);
});

test("a reload of /admin as role 6 shows the page after a short check", async ({ page }) => {
  await signIn(page, 6);
  await page.goto("/#/admin");
  await expect(page.getByRole("tab", { name: "Task Details" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Task Details" })).toBeVisible();
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toHaveCount(0);
});

test("role 4 opens /workspaces but not /admin", async ({ page }) => {
  await signIn(page, 4);
  await page.goto("/#/workspaces");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toHaveCount(0);
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toBeVisible();
});

test("role 5 (a superuser owner) opens the two dataset pages whose buttons only role 6 can click, role 4 does not", async ({
  page,
}) => {
  await signIn(page, 5);
  await page.goto("/#/datasets/automate");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toHaveCount(0);
  await page.goto("/#/datasets/create-dataset-and-project");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toHaveCount(0);
});

test("role 4 sees Not available on the two dataset pages of roles 5 and 6", async ({ page }) => {
  await signIn(page, 4);
  await page.goto("/#/datasets/automate");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toBeVisible();
  await page.goto("/#/datasets/create-dataset-and-project");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toBeVisible();
});

test("role 6 opens /datasets/automate", async ({ page }) => {
  await signIn(page, 6);
  await page.goto("/#/datasets/automate");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toHaveCount(0);
});

test("the role is read from the server, not from the page's storage", async ({ page }) => {
  await signIn(page, 1);
  await page.addInitScript(() => {
    localStorage.setItem("role", "6");
    localStorage.setItem("userRole", "6");
  });
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toBeVisible();
});

test("an unknown path shows Page not found signed in, inside the shell", async ({ page }, testInfo) => {
  await signIn(page, 1);
  await page.goto("/#/nothing");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to your projects" })).toHaveAttribute("href", "#/projects");
  await expectNoSideScroll(page, testInfo);
  expect((await analyze(page)).violations).toEqual([]);
});

test("an unknown path shows Page not found signed out, with no request for the signed-in user", async ({ page }, testInfo) => {
  const requests = [];
  await mockApi(page);
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  await page.goto("/#/nothing");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to the start page" })).toHaveAttribute("href", "#/");
  await expect(page).toHaveURL(/#\/nothing$/);
  expect(requests.filter((path) => path.includes("/users/account/me/fetch"))).toEqual([]);
  await expectNoSideScroll(page, testInfo);
  expect((await analyze(page)).violations).toEqual([]);
});

test("a signed-out visit to a signed-in page still goes to the start page", async ({ page }) => {
  await mockApi(page);
  await page.goto("/#/admin");
  await expect(page).toHaveURL(/#\/$/);
});

test("a ?next= address is ignored", async ({ page }) => {
  await signIn(page, 1);
  await page.goto("/#/admin?next=https://elsewhere.example/");
  await expect(page.getByRole("heading", NOT_AVAILABLE)).toBeVisible();
  expect(page.url()).toContain("localhost");
});
