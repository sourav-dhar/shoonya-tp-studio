const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// Runs on both the desktop and the mobile (360 px) projects.

test.beforeEach(async ({ page }) => {
  await mockApi(page, { login: "ok" });
  // Settle the entrance animation so geometry checks are stable.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#/");
});

test("landing renders the atlas", async ({ page }) => {
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Every language of Tripura, on one sheet.",
    })
  ).toBeVisible();
  const plots = page.getByRole("group", { name: "Languages" }).getByRole("button");
  await expect(plots).toHaveCount(14);
  await expect(
    page.getByRole("button", { name: /Kokborok, 6,724 items/ })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join a language" })).toBeVisible();
});

test("plot press shows details", async ({ page }) => {
  await page.getByRole("button", { name: /Chakma/ }).click();
  await expect(
    page.getByRole("region", { name: "Chakma" }).getByText(/No data yet/)
  ).toBeVisible();

  await page.getByRole("button", { name: /Kokborok/ }).click();
  await expect(
    page.getByRole("region", { name: "Kokborok" }).getByText("2,514")
  ).toBeVisible();
});

test("keyboard opens a plot", async ({ page }) => {
  const chakma = page.getByRole("button", { name: /Chakma/ });
  await chakma.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Chakma" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Chakma" })).toHaveCount(0);
  await expect(chakma).toBeFocused();
});

test("the detail stays in view after pressing the last plot", async ({ page }) => {
  // Below 900 px the detail sits pinned above the plot grid; on desktop it is
  // part of the first viewport and the whole field is short enough to see.
  test.skip(page.viewportSize().width >= 900, "narrow layout only");
  const last = page.getByRole("group", { name: "Languages" }).getByRole("button").last();
  await last.click();
  const detail = page.getByRole("region", { name: "Uchai" });
  await expect(detail).toBeVisible();
  const box = await detail.boundingBox();
  const viewport = page.viewportSize();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
});

test("the page does not scroll sideways", async ({ page }) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("join shows the invitation text", async ({ page }) => {
  await page.getByRole("button", { name: "Join a language" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/by invitation only/i)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Email us to join" })).toHaveCount(0);
});

test("onboarding steps sit below the sheet", async ({ page }) => {
  const steps = page.getByRole("list", { name: "Steps to take part" });
  await expect(steps.getByRole("listitem")).toHaveCount(3);
  await expect(steps).toContainText("Get invited");
});
