const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");

// WCAG 2 A and AA rules on the landing page, its open login sheet and the
// restyled auth pages. Desktop project only (see playwright.config.js).

const analyze = (page) =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  // Settle the entrance animation so colours are final when axe reads them.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("landing page has no axe violations", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("landing page with the login sheet open has no axe violations", async ({ page }) => {
  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("forgot-password page has no axe violations", async ({ page }) => {
  await page.goto("/#/forgot-password");
  await expect(page.getByRole("heading", { level: 1, name: "Forgot password?" })).toBeVisible();
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("sign-up page has no axe violations", async ({ page }) => {
  await page.goto("/#/invite/abc");
  await expect(page.getByRole("heading", { level: 1, name: "Create new account" })).toBeVisible();
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("confirm-password page has no axe violations", async ({ page }) => {
  await page.goto("/#/forget-password/confirm/uid1/tok1");
  await expect(page.getByRole("heading", { level: 1, name: "Confirm Forgot Password" })).toBeVisible();
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("auth pages with validation errors showing have no axe violations", async ({ page }) => {
  await page.goto("/#/invite/abc");
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Invalid email")).toBeVisible();
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});
