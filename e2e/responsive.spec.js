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

const WIDTH = 360;

// Chromium on a mobile device widens the layout viewport to fit overflowing
// content (innerWidth and scrollWidth both grow), so the widths are compared with
// the fixed device width, and with the visual viewport, never with innerWidth alone.
const overflow = (page) =>
  page.evaluate(
    (width) =>
      Math.max(
        document.documentElement.scrollWidth,
        window.innerWidth,
        window.visualViewport.width,
        document.body.scrollWidth
      ) - width,
    WIDTH
  );

for (const [name, route] of ROUTES) {
  test(`${name} does not scroll sideways at 360px`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(page.viewportSize().width).toBe(WIDTH);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test("the landing page shows Log in and its tabs inside the 360px width", async ({ page }) => {
  await page.goto("/#/");
  const targets = [
    page.getByRole("button", { name: "Log in" }),
    page.getByRole("tab", { name: /^Kokborok/ }),
    page.getByRole("tab", { name: /^Other languages/ }),
  ];
  for (const target of targets) {
    await expect(target).toBeVisible();
    const box = await target.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(WIDTH);
  }
});

test("the landing page with the login sheet open does not scroll sideways", async ({ page }) => {
  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

// The Join panel must sit fully inside the viewport (a global Dialog min-width
// of 360px once pushed it to x = -25..385 at 360px).
for (const width of [360, 320]) {
  test(`the Join panel stays inside the viewport at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/#/");
    await page.getByRole("button", { name: "Join a language" }).first().click();
    // MUI gives the dialog role to the paper itself.
    const paper = page.getByRole("dialog");
    await expect(paper).toBeVisible();
    const { left, right } = await paper.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right };
    });
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(width);
  });
}

// Proof that the check above can fail: a 400px-wide element pushes the measured
// width past 360 on every route, so a real overflow would turn those tests red.
for (const [name, route] of ROUTES) {
  test(`the overflow check detects a 400px element on ${name}`, async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.evaluate(() => {
      const wide = document.createElement("div");
      wide.style.cssText = "width:400px;height:10px";
      document.getElementById("root").appendChild(wide);
    });
    expect(await overflow(page)).toBeGreaterThan(0);
  });
}
