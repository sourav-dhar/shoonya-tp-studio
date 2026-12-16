const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// The login form lives in the landing page's login sheet, so each test opens it
// first. Desktop only for now; the mobile project enables this file in Task 7.
async function openSheet(page) {
  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  return page.getByRole("dialog");
}

async function submit(dialog, email, password) {
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Password", { exact: true }).fill(password);
  await dialog.getByRole("button", { name: "Log in" }).click();
}

test("logs in and lands on projects", async ({ page }) => {
  await mockApi(page, { login: "ok" });
  const dialog = await openSheet(page);
  await submit(dialog, "test@example.com", "pw");
  await expect(page).toHaveURL(/#\/projects/);
});

test("shows an error for bad credentials", async ({ page }) => {
  await mockApi(page, { login: "fail" });
  const dialog = await openSheet(page);
  await submit(dialog, "test@example.com", "wrong");
  await expect(page.getByText("Invalid credentials")).toBeVisible();
});

test("shows a fallback message when the response has no message", async ({ page }) => {
  await mockApi(page, { login: "noMessage" });
  const dialog = await openSheet(page);
  await submit(dialog, "test@example.com", "pw");
  await expect(
    page.getByText("Could not sign in. Check your details and try again.")
  ).toBeVisible();
});

test("shows a connection message when the network fails", async ({ page }) => {
  await mockApi(page, { login: "networkError" });
  const dialog = await openSheet(page);
  await submit(dialog, "test@example.com", "pw");
  await expect(
    page.getByText("Could not reach the server. Check your connection and try again.")
  ).toBeVisible();
});
