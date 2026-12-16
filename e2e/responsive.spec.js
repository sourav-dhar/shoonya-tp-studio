const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// The mobile project (360 x 740, touch) must never need a sideways scroll.

const ROUTES = [
  ["the landing page", "/#/"],
  ["the forgot-password page", "/#/forgot-password"],
  ["the confirm-password page", "/#/forget-password/confirm/uid1/tok1"],
  ["the sign-up page", "/#/invite/abc"],
];

test.beforeEach(async ({ page }) => {
  await mockApi(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
});

const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const [name, route] of ROUTES) {
  test(`${name} does not scroll sideways at 360px`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(page.viewportSize().width).toBe(360);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test("the landing page shows Log in and a plot inside the 360px width", async ({ page }) => {
  await page.goto("/#/");
  const targets = [
    page.getByRole("button", { name: "Log in" }),
    page.getByRole("group", { name: "Languages" }).getByRole("button").first(),
  ];
  for (const target of targets) {
    await expect(target).toBeVisible();
    const box = await target.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }
});

test("the landing page with the login sheet open does not scroll sideways", async ({ page }) => {
  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
