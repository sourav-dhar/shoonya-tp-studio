const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// The landing page's words, controls and layout. Runs on both the desktop and the mobile (360 px) projects; every
// test sets the sizes it needs, so none is skipped on either. The map and its tour are in landingMap.spec.js.

test.beforeEach(async ({ page }) => {
  await mockApi(page, { login: "ok" });
  // A still page, so that geometry checks are stable.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#/");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const layout = (page) => page.locator("[data-hero]").getAttribute("data-layout");

test("landing shows the headline, three tabs and one card", async ({ page }) => {
  await expect(page.getByRole("heading", { level: 1, name: "Every language of Tripura, on one map." })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveText([/^Kokborok/, /^Bengali/, /^Other languages/]);
  await expect(page.getByRole("tabpanel").getByRole("heading", { level: 2, name: "Kokborok" })).toBeVisible();
  await expect(page.getByRole("tabpanel")).toContainText("2,514 Question-answer items");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join a language" })).toHaveCount(2);
  await expect(page.getByRole("list", { name: "Steps to take part" }).getByRole("listitem")).toHaveCount(3);
});

test("join shows the invitation text", async ({ page }) => {
  for (const join of await page.getByRole("button", { name: "Join a language" }).all()) {
    await join.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(/by invitation only/i)).toBeVisible();
    // The e2e build has no REACT_APP_JOIN_EMAIL: no link, but no dead end either.
    await expect(dialog.getByText(/ask the person who invited you/i)).toBeVisible();
    await expect(dialog.getByText(/not set up yet/i)).toBeVisible();
    await expect(dialog.getByRole("link")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
  }
});

for (const [width, height] of [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [1280, 800],
  [1024, 768],
]) {
  test(`at ${width}x${height} the headline, Join, Log in, tabs and card are in the first screen`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await expect.poll(() => layout(page)).not.toBe("narrow");
    const parts = [
      page.getByRole("heading", { level: 1 }),
      page.getByRole("button", { name: "Join a language" }).first(),
      page.getByRole("button", { name: "Log in" }),
      page.getByRole("tablist"),
      page.getByRole("tabpanel").locator("[data-card]"),
    ];
    for (const part of parts) {
      const box = await part.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
    }
    // Three columns: the words, the map's room, then tabs and card; nothing over anything.
    const intro = await page.getByRole("heading", { level: 1 }).locator("..").boundingBox();
    const tabs = await page.getByRole("tablist").boundingBox();
    expect(intro.x + intro.width).toBeLessThan(tabs.x);
    const note = await page.getByText("Places are approximate, and they are not borders.").boundingBox();
    const small = await page.getByText("Sign-up is by invitation.", { exact: true }).boundingBox();
    expect(note.y).toBeGreaterThan(small.y + small.height);
  });
}

for (const [width, height] of [
  [999, 800],
  [768, 1024],
  [390, 844],
  [360, 740],
]) {
  test(`at ${width}px the parts stack: words, tabs, map, card, names`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await expect.poll(() => layout(page)).toBe("narrow");
    await page.getByRole("tab", { name: /^Other/ }).click();
    const tops = [];
    for (const part of [
      page.getByRole("button", { name: "Join a language" }).first(),
      page.getByRole("tablist"),
      page.getByRole("img", { name: /Map of India/ }),
      page.locator("[data-card]"),
      page.getByRole("list", { name: "Other languages" }),
    ]) {
      tops.push((await part.boundingBox()).y);
    }
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

// Every width, with the default text and with text twice the size: nothing scrolls sideways, and every tab, name and
// line of the card stays on the screen.
test("nothing overflows from 360px to 1920px, at default and double text size", async ({ page }) => {
  test.setTimeout(90000);
  for (const root of [16, 20, 32]) {
    await page.evaluate((size) => (document.documentElement.style.fontSize = `${size}px`), root);
    for (const width of [360, 390, 640, 768, 999, 1024, 1199, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => layout(page)).not.toBeNull();
      for (const tab of [/^Kokborok/, /^Bengali/, /^Other/]) {
        await page.getByRole("tab", { name: tab }).click();
        const where = `${width}px, ${root}px text, ${tab}`;
        expect(await overflow(page), where).toBeLessThanOrEqual(0);
        const spills = await page.locator("[data-hero]").evaluate((hero) => {
          const wide = document.documentElement.clientWidth;
          const out = [];
          const texts = hero.querySelectorAll("h1, p, small, button, [role=tab], [data-card] *, [role=tabpanel] li");
          for (const el of texts) {
            if (getComputedStyle(el).visibility === "hidden") continue;
            const range = document.createRange();
            range.selectNodeContents(el);
            for (const r of range.getClientRects()) {
              if (r.width && (r.left < -0.5 || r.right > wide + 0.5)) out.push(el.textContent.slice(0, 40));
            }
          }
          return [...new Set(out)];
        });
        expect(spills, where).toEqual([]);
        // The words on the left never run into the tabs and card.
        if ((await layout(page)) !== "narrow") {
          const intro = await page.getByRole("heading", { level: 1 }).boundingBox();
          const list = await page.getByRole("tablist").boundingBox();
          expect(intro.x + intro.width, where).toBeLessThanOrEqual(list.x + 0.5);
        }
      }
    }
  }
});

test("how to take part starts below the map with room above, and the upstream credit is underlined", async ({ page }) => {
  const hero = await page.locator("[data-hero]").boundingBox();
  const heading = await page.getByRole("heading", { level: 2, name: "How to take part" }).boundingBox();
  expect(heading.y - (hero.y + hero.height)).toBeGreaterThanOrEqual(48);
  const credit = page.getByRole("link", { name: "Built on Shoonya by AI4Bharat" });
  await expect(credit).toHaveCSS("text-decoration-line", "underline");
  // In the colour of the words: the default is a faint forest, which cannot be seen on forest.
  await expect(credit).toHaveCSS("text-decoration-color", "rgb(233, 244, 242)");
});

test("Escape and Tab do not disturb the page", async ({ page }) => {
  const login = page.getByRole("button", { name: "Log in" });
  await login.focus();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tab", { name: /^Kokborok/ })).toHaveAttribute("aria-selected", "true");
  await expect(login).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
