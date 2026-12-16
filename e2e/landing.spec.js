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

// First viewport at common desktop and tablet sizes: the headline, Join and
// Log in must be fully on screen, wherever the plate ends up.
const FIRST_VIEWPORTS = [
  [1440, 900],
  [1366, 768],
  [1280, 800],
  [1024, 768],
  [768, 1024],
];

for (const [width, height] of FIRST_VIEWPORTS) {
  test(`first viewport at ${width}x${height} shows headline, Join and Log in`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "sizes set explicitly");
    await page.setViewportSize({ width, height });
    const parts = [
      page.getByRole("heading", { level: 1 }),
      page.getByRole("button", { name: "Join a language" }),
      page.getByRole("button", { name: "Log in" }),
    ];
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  });
}

// Opening, switching and closing the detail must not move anything else.
for (const [width, height] of [
  [1440, 900],
  [1280, 800],
]) {
  test(`detail changes cause no layout shift at ${width}x${height}`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "sizes set explicitly");
    await page.setViewportSize({ width, height });
    const top = (locator) => locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const h1 = page.getByRole("heading", { level: 1 });
    const grid = page.getByRole("group", { name: "Languages" });
    const before = [await top(h1), await top(grid)];

    await page.getByRole("button", { name: /Halam/ }).click();
    await expect(page.getByRole("region", { name: "Halam" })).toBeVisible();
    expect([await top(h1), await top(grid)]).toEqual(before);

    // Second press closes it; the hint takes its place.
    await page.getByRole("button", { name: /Halam/ }).click();
    await expect(page.getByText("Press a language to see its data.")).toBeVisible();
    expect([await top(h1), await top(grid)]).toEqual(before);

    await page.getByRole("button", { name: /Kokborok/ }).click();
    await expect(page.getByRole("region", { name: "Kokborok" })).toBeVisible();
    expect([await top(h1), await top(grid)]).toEqual(before);
  });
}

// After Close, pressing a plot far down moves focus into a new detail, which
// must be on screen.
for (const [width, height] of [
  [1280, 800],
  [1024, 768],
]) {
  test(`the focused detail is in view after Close and the last plot at ${width}x${height}`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "sizes set explicitly");
    await page.setViewportSize({ width, height });
    await page.getByRole("region", { name: "Kokborok" }).getByRole("button", { name: "Close" }).click();
    const last = page.getByRole("group", { name: "Languages" }).getByRole("button").last();
    await last.click();
    const detail = page.getByRole("region", { name: "Uchai" });
    await expect(detail).toBeFocused();
    const box = await detail.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
  });
}

test("Escape outside the plot field does not close the detail or move focus", async ({ page }) => {
  const login = page.getByRole("button", { name: "Log in" });
  await login.focus();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Kokborok" })).toBeVisible();
  await expect(login).toBeFocused();
  const scrollY = await page.evaluate(() => window.scrollY);
  expect(scrollY).toBe(0);
});
