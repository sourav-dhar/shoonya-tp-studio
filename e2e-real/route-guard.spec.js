// The route guard against real roles (D3; owed by 3a-3.2). The mocked route-guard.spec.js covers the table; this shows
// that the roles the real backend reports are the ones it reads. Read-only.
const { test, expect } = require("./support/test");
const { loginViaUi } = require("./support/login");

const NOT_AVAILABLE = "Not available for your role";

// Signs in, waits for the app's own `me` answer (the role the guard reads), then opens the address.
async function open(page, key, route) {
  const me = page.waitForResponse(
    (response) => response.request().method() === "GET" && new URL(response.url()).pathname === "/users/account/me/fetch/"
  );
  await loginViaUi(page, key);
  expect((await me).status()).toBe(200);
  await expect(page).toHaveURL(/#\/projects$/);
  await page.goto(`/#${route}`);
}

// The control for the two refusals below: a role that may open /admin gets the page.
test("an admin can open /admin", async ({ page }) => {
  await open(page, "admin", "/admin");
  await expect(page.getByRole("tab", { name: "Task Details" })).toBeVisible();
  await expect(page.getByRole("heading", { name: NOT_AVAILABLE })).toHaveCount(0);
});

test("an annotator cannot open /admin", async ({ page }) => {
  await open(page, "annotator", "/admin");
  await expect(page.getByRole("heading", { level: 1, name: NOT_AVAILABLE })).toBeVisible();
});

test("a manager can open /workspaces and cannot open /admin", async ({ page }) => {
  await open(page, "manager", "/workspaces");
  await expect(page.getByRole("gridcell", { name: "Kokborok text (seed)", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: NOT_AVAILABLE })).toHaveCount(0);
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { level: 1, name: NOT_AVAILABLE })).toBeVisible();
});
