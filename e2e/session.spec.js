const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// A signed-in browser whose access token has expired. The tokens are planted once per tab (the guard keeps
// the init script from re-planting them after the app has cleared them and reloaded).
async function plantStaleSession(page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("shoonya_access_token", "stale-access");
      localStorage.setItem("shoonya_refresh_token", "stale-refresh");
      localStorage.setItem("email_id", "test@example.com");
    }
  });
}

test("an expired session returns to the landing page, clears the tokens and says why", async ({ page }) => {
  await mockApi(page, { session: "expired" });
  await plantStaleSession(page);

  await page.goto("/#/projects");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Every language of Tripura");
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByText("Your session expired, please log in again.")).toBeVisible();

  const stored = await page.evaluate(() => ({
    access: localStorage.getItem("shoonya_access_token"),
    refresh: localStorage.getItem("shoonya_refresh_token"),
    email: localStorage.getItem("email_id"),
  }));
  expect(stored).toEqual({ access: null, refresh: null, email: null });
});

test("after the redirect the visitor can log in again", async ({ page }) => {
  await mockApi(page, { session: "expired" });
  await plantStaleSession(page);
  await page.goto("/#/projects");
  await expect(page).toHaveURL(/#\/$/);

  // The API accepts the new session now.
  await page.unroute("http://api.test/**");
  await mockApi(page, { login: "ok" });
  await page.getByRole("button", { name: "Log in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill("test@example.com");
  await dialog.getByLabel("Password", { exact: true }).fill("pw");
  await dialog.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/#\/projects/);
});

test("a failed login is not mistaken for an expired session", async ({ page }) => {
  await mockApi(page, { login: "fail" });
  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill("test@example.com");
  await dialog.getByLabel("Password", { exact: true }).fill("wrong");
  await dialog.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Invalid credentials")).toBeVisible();
  await expect(page.getByText("Your session expired, please log in again.")).toHaveCount(0);
});
