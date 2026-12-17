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
  await expect(page.getByRole("heading", { level: 1, name: "Choose a new password" })).toBeVisible();
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

// Error states. MUI fades the label colour in over 200ms (reduced motion does not
// stop it), so transitions are switched off before the state is triggered and the
// error label's final colour is asserted before axe reads it.
const ERROR_RED = "rgb(198, 40, 40)";

async function noTransitions(page) {
  await page.addStyleTag({
    content: "*,*::before,*::after{transition:none!important;animation:none!important}",
  });
}

async function expectErrorLabel(page, name) {
  await expect(page.locator("label.Mui-error", { hasText: name })).toHaveCSS("color", ERROR_RED);
}

test("sign-up with an empty submit has no axe violations", async ({ page }) => {
  await page.goto("/#/invite/abc");
  await noTransitions(page);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter a valid email address, like name@example.com.")).toBeVisible();
  await expectErrorLabel(page, "Email");
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("sign-up with a short password has no axe violations", async ({ page }) => {
  await page.goto("/#/invite/abc");
  await noTransitions(page);
  await page.getByLabel("Email").fill("a@b.co");
  await page.getByLabel("Username").fill("Name");
  await page.getByLabel("Password", { exact: true }).fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/Use at least 8 characters/)).toBeVisible();
  await expectErrorLabel(page, "Password");
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("sign-up with mismatched passwords has no axe violations", async ({ page }) => {
  await page.goto("/#/invite/abc");
  await noTransitions(page);
  await page.getByLabel("Email").fill("a@b.co");
  await page.getByLabel("Username").fill("Name");
  await page.getByLabel("Password", { exact: true }).fill("Str0ng!pass");
  await page.getByLabel("Confirm password").fill("different");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("The passwords do not match. Enter the same password in both fields.")).toBeVisible();
  await expectErrorLabel(page, "Confirm password");
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("forgot-password with an invalid email has no axe violations", async ({ page }) => {
  await page.goto("/#/forgot-password");
  await noTransitions(page);
  await page.getByLabel("Email").fill("not-an-email");
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page.getByText("Enter a valid email address, like name@example.com.")).toBeVisible();
  await expectErrorLabel(page, "Email");
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});

test("confirm-password with mismatched passwords has no axe violations", async ({ page }) => {
  await page.goto("/#/forget-password/confirm/uid1/tok1");
  await noTransitions(page);
  await page.getByLabel("New password", { exact: true }).fill("Str0ng!pass");
  await page.getByLabel("Confirm new password").fill("different");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("The passwords do not match. Enter the same password in both fields.")).toBeVisible();
  await expectErrorLabel(page, "Confirm new password");
  const { violations } = await analyze(page);
  expect(violations).toEqual([]);
});
