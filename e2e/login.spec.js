const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

const EMAIL = "Enter your Email ID*";
const PASSWORD = "Enter your Password*";

test("logs in and lands on projects", async ({ page }) => {
  await mockApi(page, { login: "ok" });
  await page.goto("/#/");
  await page.getByPlaceholder(EMAIL).fill("test@example.com");
  await page.getByPlaceholder(PASSWORD).fill("pw");
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).toHaveURL(/#\/projects/);
});

test("shows an error for bad credentials", async ({ page }) => {
  await mockApi(page, { login: "fail" });
  await page.goto("/#/");
  await page.getByPlaceholder(EMAIL).fill("test@example.com");
  await page.getByPlaceholder(PASSWORD).fill("wrong");
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page.getByText("Invalid credentials")).toBeVisible();
});
