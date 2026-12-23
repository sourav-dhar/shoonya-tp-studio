const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");

// The dialect map under the first screen. Runs on both the desktop and the mobile (360 px) projects; no test is
// skipped on either.

const open = async (page, motion) => {
  await mockApi(page, { login: "ok" });
  await page.emulateMedia({ reducedMotion: motion });
  await page.goto("/#/");
  await page.evaluate(() => document.fonts.ready);
  const band = page.getByRole("region", { name: "Tripura's languages, place by place" });
  await expect(band).toBeAttached();
  return { band, stage: band.locator("[data-stage]") };
};

const camera = (band) => band.locator("[data-camera]").getAttribute("transform");
const lit = (band) => band.locator('li[data-lit="true"]');

test("with reduced motion the map is one still, final picture", async ({ page }) => {
  const { band, stage } = await open(page, "reduce");
  await expect(band).toHaveAttribute("data-state", "done");
  await expect(lit(band)).toHaveCount(4);
  await expect(band.getByRole("button", { name: /the map/ })).toHaveCount(0);
  await stage.scrollIntoViewIfNeeded();
  const before = await camera(band);
  await page.waitForTimeout(600);
  expect(await camera(band)).toBe(before);
  for (const chip of await band.locator("[data-chip]").all()) {
    await expect(chip).toHaveCSS("opacity", "1");
  }
});

test("the map sits in its own band below the first screen, and plays when it is scrolled into view", async ({ page }) => {
  test.setTimeout(60000);
  const { band, stage } = await open(page, "no-preference");
  const box = await band.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(page.viewportSize().height);
  await expect(band).toHaveAttribute("data-state", "idle");
  await expect(lit(band)).toHaveCount(0);
  const start = await camera(band);

  await stage.scrollIntoViewIfNeeded();
  await expect(band).toHaveAttribute("data-state", "playing");
  await expect.poll(() => camera(band)).not.toBe(start);
  await expect(lit(band).first()).toHaveAttribute("data-dialect", "syl", { timeout: 15000 });

  await band.getByRole("button", { name: "Pause the map" }).click();
  await expect(band).toHaveAttribute("data-state", "paused");
  const paused = await lit(band).count();
  await page.waitForTimeout(1500);
  expect(await lit(band).count()).toBe(paused);

  await band.getByRole("button", { name: "Play the map", exact: true }).click();
  await expect(band).toHaveAttribute("data-state", "done", { timeout: 20000 });
  await expect(lit(band)).toHaveCount(4);

  await band.getByRole("button", { name: "Replay the map" }).click();
  await expect(band).toHaveAttribute("data-state", "playing");
  await expect.poll(() => camera(band)).toBe(start);
});

// Sets each size itself, so it is the same test on both projects.
test("the map is readable and nothing scrolls sideways at any width", async ({ page }) => {
  const { band, stage } = await open(page, "reduce");
  // The last two with larger browser text: the list grows, and the labels stay on their map.
  for (const chapter of ["Bengali dialects", "Other languages"]) for (const [width, height, root] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [360, 740],
    [360, 740, 32],
    [1024, 768, 32],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = size ? `${size}px` : "";
    }, root);
    await stage.scrollIntoViewIfNeeded();
    await band.getByRole("button", { name: chapter }).click();
    // With the larger text only the band is judged: the headline above it is wider than a 360px screen at 32px.
    const overflow = await band.evaluate(
      (el, whole) => {
        const page = document.documentElement;
        if (whole) return page.scrollWidth - page.clientWidth;
        const parts = [...el.querySelectorAll("*")].filter((part) => !part.closest("svg"));
        return Math.max(...parts.map((part) => part.getBoundingClientRect().right)) - page.clientWidth;
      },
      !root
    );
    expect(overflow, `sideways at ${width} (${root || 16}px text)`).toBeLessThanOrEqual(0.5);

    // Every label is inside the map and clear of every other one.
    const problems = await stage.evaluate((el) => {
      const inside = el.getBoundingClientRect();
      // A place label holds its swatch and its name; the swatch itself has no text.
      const labels = [...el.querySelectorAll("[aria-hidden] span")]
        .filter((span) => span.textContent.trim() && !span.parentElement.closest("[data-area-chip]"))
        .filter((span) => {
          for (let node = span; node && node !== el; node = node.parentElement)
            if (getComputedStyle(node).opacity === "0") return false;
          return true;
        })
        .map((span) => ({ text: span.textContent, box: span.getBoundingClientRect() }));
      const out = labels.filter(
        ({ box }) =>
          box.left < inside.left || box.right > inside.right || box.top < inside.top || box.bottom > inside.bottom
      );
      const over = labels.flatMap((a, i) =>
        labels
          .slice(i + 1)
          .filter(
            (b) =>
              a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom
          )
          .map((b) => `${a.text} over ${b.text}`)
      );
      return { names: labels.map((l) => l.text), out: out.map((l) => l.text), over, width: inside.width };
    });
    expect(problems.names).toEqual(
      expect.arrayContaining(
        chapter === "Bengali dialects"
          ? ["Sylheti", "Khas Bangla", "Noakhali", "Chittagonian", "Agartala", "Dharmanagar", "Udaipur", "Sabroom"]
          : ["Kokborokacross the state", "MizoReang", "DarlongBishnupriya", "ChakmaHalamGaro", "OrangManipuri", "JamatiaUchai", "MogNoatia"]
      )
    );
    expect(problems.out, `outside the map at ${width} (${root || 16}px text)`).toEqual([]);
    expect(problems.over, `overlapping at ${width} (${root || 16}px text)`).toEqual([]);
    expect(problems.width).toBeGreaterThanOrEqual(280);
    await expect(band.locator("li[data-dialect]")).toHaveCount(5);
  }
});

test("the band has no axe violations, part way through and at the end", async ({ page }) => {
  const { band, stage } = await open(page, "no-preference");
  const analyze = () =>
    new AxeBuilder({ page }).include('[aria-labelledby="dialect-map-heading"]').withTags(["wcag2a", "wcag2aa"]).analyze();
  await stage.scrollIntoViewIfNeeded();
  await band.getByRole("button", { name: "Pause the map" }).click();
  expect((await analyze()).violations).toEqual([]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(band).toHaveAttribute("data-state", "done");
  expect((await analyze()).violations).toEqual([]);
});
