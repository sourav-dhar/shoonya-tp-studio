const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// Runs on both the desktop and the mobile (360 px) projects.

test.beforeEach(async ({ page }) => {
  await mockApi(page, { login: "ok" });
  // Settle the entrance animation so geometry checks are stable.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#/");
  // Geometry checks need the web fonts settled and the headline rendered.
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("landing renders the atlas", async ({ page }) => {
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Every language of Tripura, on one map.",
    })
  ).toBeVisible();
  const plots = page.getByRole("group", { name: "Languages" }).getByRole("button");
  await expect(plots).toHaveCount(15);
  await expect(
    page.getByRole("button", { name: /Kokborok, 6,724 items/ })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join a language" })).toBeVisible();
});

test("plot press shows details", async ({ page }) => {
  await page.getByRole("button", { name: /Chakma/ }).click();
  await expect(
    page.getByRole("region", { name: "Chakma" }).getByText(/Waiting for its first annotators/)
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
  // The e2e build has no REACT_APP_JOIN_EMAIL: no link, but no dead end either.
  await expect(dialog.getByText(/ask the person who invited you/i)).toBeVisible();
  await expect(dialog.getByText(/not set up yet/i)).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Copy address" })).toHaveCount(0);
});

test("the Bengali dialects are their own group, and a press shows the dialect", async ({ page }) => {
  const section = page.getByRole("region", { name: "Bengali, as Tripura speaks it" });
  const plots = section.getByRole("group", { name: "Bengali dialects" }).getByRole("button");
  await expect(plots).toHaveCount(5);

  // Khas Bangla is open on arrival, so pressing another switches the card and focus stays on the plot.
  await expect(section.getByRole("region", { name: "Khas Bangla" })).toBeVisible();
  const plot = section.getByRole("button", { name: /Chittagonian/ });
  await plot.click();
  const detail = section.getByRole("region", { name: "Chittagonian" });
  await expect(plot).toBeFocused();
  await expect(detail).toBeInViewport();
  await expect(detail.getByText(/annotated in this dialect yet/)).toBeVisible();
});

// Every dialect name fits on one line of its own cell at the default text size.
// One test that sets each size itself, so it runs (never skips) on both projects.
test("dialect names are not broken across lines at any width", async ({ page }) => {
  const plots = page.getByRole("group", { name: "Bengali dialects" }).getByRole("button");
  await expect(plots).toHaveCount(5);
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [360, 740],
  ]) {
    await page.setViewportSize({ width, height });
    const broken = await plots.evaluateAll((buttons) =>
      buttons
        .map((button) => button.querySelector('span[lang="en"]'))
        .filter((name) => {
          const range = document.createRange();
          range.selectNodeContents(name);
          return range.getClientRects().length > 1;
        })
        .map((name) => name.textContent)
    );
    expect(broken, `broken names at ${width}px`).toEqual([]);
  }
});

test("onboarding steps sit below the map", async ({ page }) => {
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

// The plate sits beside the headline from 1024px (3 plot columns, smaller plots,
// a headline sized with the viewport); below that it stacks under the headline
// and Join. A filled territory (the Kokborok plot) is in the first viewport at
// every desktop size, where it used to need about 1335px.
for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1366, 768],
  [1440, 900],
]) {
  test(`the Kokborok plot is fully inside the first viewport at ${width}x${height}`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "sizes set explicitly");
    await page.setViewportSize({ width, height });
    const box = await page.getByRole("button", { name: /Kokborok, 6,724 items/ }).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);

    // Bengali is not below the fold: its heading is there too, and from 1280px
    // its dialects as well.
    const bengali = [page.getByRole("heading", { level: 2, name: "Bengali, as Tripura speaks it" })];
    if (width >= 1280) bengali.push(page.getByRole("button", { name: /Khas Bangla/ }));
    for (const part of bengali) {
      const found = await part.boundingBox();
      expect(found.y + found.height).toBeLessThanOrEqual(height);
    }
  });
}

for (const width of [768, 900, 1023, 1024, 1100, 1280, 1349, 1366, 1440]) {
  test(`layout at ${width}px is ${width >= 1024 ? "side by side" : "stacked"}`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "sizes set explicitly");
    await page.setViewportSize({ width, height: 900 });
    const join = await page.getByRole("button", { name: "Join a language" }).boundingBox();
    const plate = await page.getByRole("region", { name: "The languages" }).boundingBox();
    const bengali = await page.getByRole("region", { name: "Bengali, as Tripura speaks it" }).boundingBox();
    const sideBySide = plate.y < join.y + join.height;
    expect(sideBySide).toBe(width >= 1024);
    // Bengali follows Join; the other languages are beside it, or under it when stacked.
    expect(bengali.y).toBeGreaterThanOrEqual(join.y + join.height);
    if (width >= 1024) expect(bengali.x + bengali.width).toBeLessThanOrEqual(plate.x);
    else expect(plate.y).toBeGreaterThanOrEqual(bengali.y + bengali.height);

    const plots = await page
      .getByRole("group", { name: "Languages" })
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons.map((b) => {
          const r = b.getBoundingClientRect();
          return { left: Math.round(r.left), top: Math.round(r.top) };
        })
      );
    const firstRow = plots.filter((p) => Math.abs(p.top - plots[0].top) <= 2);
    const columns = new Set(firstRow.map((p) => p.left)).size;
    // Beside the headline the plate has 3 columns (4 from about 1350px); stacked
    // it is full width and holds at least as many.
    expect(columns).toBeGreaterThanOrEqual(3);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

// Pressing a plot lifts its sheet (raised, a little larger, a shadow with offset
// and blur) and fills the territory; the other plots stay flat.
test("pressing a plot lifts its sheet and fills the territory", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "one project is enough");
  const sheet = (name) =>
    page.getByRole("button", { name }).locator(".plot-sheet").first();
  const style = (locator) =>
    locator.evaluate((el) => {
      const cs = getComputedStyle(el);
      const path = el.querySelector(".plot-fill");
      return {
        transform: cs.transform,
        filter: cs.filter,
        fill: getComputedStyle(path).fill,
        territory: el.closest("button").dataset.territory,
      };
    });

  const chakma = /Chakma, open for the first annotators/;
  const before = await style(sheet(chakma));
  expect(before.transform).toBe("none");
  expect(before.territory).toBe("open");

  await page.getByRole("button", { name: chakma }).click();
  await page.mouse.move(2, 2);
  // Reduced motion is on in this suite, so the change is instant.
  const pressed = await style(sheet(chakma));
  expect(pressed.transform).not.toBe("none");
  const [a, , , d, , ty] = pressed.transform.match(/-?\d*\.?\d+/g).map(Number);
  expect(a).toBeGreaterThan(1);
  expect(d).toBeGreaterThan(1);
  expect(ty).toBeLessThan(0);
  // drop-shadow(colour offset-x offset-y blur): a vertical offset and a blur.
  const shadow = pressed.filter.match(/drop-shadow\(.*?\s(-?[\d.]+)px\s(-?[\d.]+)px\s([\d.]+)px/)
    || pressed.filter.match(/drop-shadow\((-?[\d.]+)px\s(-?[\d.]+)px\s([\d.]+)px/);
  expect(shadow, pressed.filter).not.toBeNull();
  expect(Number(shadow[2])).toBeGreaterThan(5);
  expect(Number(shadow[3])).toBeGreaterThan(5);
  expect(pressed.territory).toBe("invited");
  expect(pressed.fill).not.toBe(before.fill);

  // Another plot is untouched, and Kokborok (default-selected until now) lets go.
  expect((await style(sheet(/Mizo/))).transform).toBe("none");
  const kokborok = await style(sheet(/Kokborok/));
  expect(kokborok.transform).toBe("none");
  expect(kokborok.territory).toBe("data");
});

// A focused plot must never sit under the sticky detail slot.
for (const [width, height] of [
  [1280, 800],
  [360, 740],
  [740, 360],
]) {
  test(`Shift+Tab through the plots keeps focus clear of the detail slot at ${width}x${height}`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "sizes set explicitly");
    await page.setViewportSize({ width, height });
    for (const [group, count] of [
      ["Languages", 15],
      ["Bengali dialects", 5],
    ]) {
      const plots = page.getByRole("group", { name: group }).getByRole("button");
      await plots.last().focus();
      for (let i = 0; i < count; i++) {
        const { plot, slot, name } = await page.evaluate(() => {
          const el = document.activeElement;
          const r = el.getBoundingClientRect();
          const s = el.closest("section").querySelector("[data-detail-slot]").getBoundingClientRect();
          return {
            name: el.getAttribute("data-plot-code"),
            plot: { top: r.top, bottom: r.bottom },
            slot: { top: s.top, bottom: s.bottom },
          };
        });
        expect(name, `step ${i} focus is on a plot`).not.toBeNull();
        expect(plot.bottom, `${name} inside viewport`).toBeLessThanOrEqual(height);
        expect(plot.top, `${name} inside viewport`).toBeGreaterThanOrEqual(0);
        const clear = plot.top >= slot.bottom - 0.5 || plot.bottom <= slot.top + 0.5;
        expect(clear, `${name} not under the slot (plot ${plot.top}-${plot.bottom}, slot ${slot.top}-${slot.bottom})`).toBe(true);
        if (i < count - 1) await page.keyboard.press("Shift+Tab");
      }
    }
  });
}

// With a larger browser text size the detail grows; it must still hold all its
// text, and growing must not push anything down.
for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test(`detail text stays inside its panel with 20px root text at ${width}x${height}`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "sizes set explicitly");
    await page.setViewportSize({ width, height });
    await page.addStyleTag({ content: "html{font-size:20px}" });
    const top = (locator) => locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const grid = page.getByRole("group", { name: "Languages" });
    const before = await top(grid);

    const insidePanel = (region) =>
      region.evaluate((panel) => {
        const p = panel.getBoundingClientRect();
        return [...panel.querySelectorAll("*")].every((el) => {
          const r = el.getBoundingClientRect();
          return r.top >= p.top - 1 && r.bottom <= p.bottom + 1 && r.left >= p.left - 1 && r.right <= p.right + 1;
        });
      });

    // Default Kokborok (two datasets) is the fullest detail.
    const kokborok = page.getByRole("region", { name: "Kokborok" });
    await expect(kokborok).toBeVisible();
    expect(await insidePanel(kokborok)).toBe(true);

    await page.getByRole("button", { name: /Chakma/ }).click();
    const chakma = page.getByRole("region", { name: "Chakma" });
    await expect(chakma).toBeVisible();
    expect(await insidePanel(chakma)).toBe(true);
    expect(await top(grid)).toBe(before);

    await page.getByRole("button", { name: /Kokborok/ }).click();
    await expect(kokborok).toBeVisible();
    expect(await insidePanel(kokborok)).toBe(true);
    expect(await top(grid)).toBe(before);

    await kokborok.getByRole("button", { name: "Close" }).click();
    await expect(page.getByText("Press a language to see its data.")).toBeVisible();
    expect(await top(grid)).toBe(before);
  });
}

// At a 32px root font (200% text) every plot label's text must stay inside its
// cell (WCAG 1.4.4): the chips grow or the words wrap, the text never spills.
for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test(`plot label text stays inside its cell with 32px root text at ${width}x${height}`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "sizes set explicitly");
    await page.setViewportSize({ width, height });
    await page.addStyleTag({ content: "html{font-size:32px}" });
    const plots = page.getByRole("group", { name: "Languages" }).getByRole("button");
    await expect(plots).toHaveCount(15);

    const spills = await plots.evaluateAll((buttons) => {
      const out = [];
      for (const button of buttons) {
        const chip = button.querySelector(":scope > span[aria-hidden]");
        // The lettering sits on the sheet, so it is measured against its own cell.
        const c = button.getBoundingClientRect();
        for (const line of chip.querySelectorAll(":scope > span")) {
          const range = document.createRange();
          range.selectNodeContents(line);
          for (const r of range.getClientRects()) {
            const over = Math.max(c.left - r.left, r.right - c.right, c.top - r.top, r.bottom - c.bottom);
            if (over > 0.5) {
              out.push(`${button.dataset.plotCode} "${line.textContent}" spills ${over.toFixed(1)}px`);
            }
          }
        }
      }
      return out;
    });
    expect(spills).toEqual([]);
  });
}
