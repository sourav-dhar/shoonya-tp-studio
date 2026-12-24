const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");

// The map, its tour and the card that follows it. Runs on both the desktop and the mobile (360 px) projects; no test is
// skipped on either.

const open = async (page, motion) => {
  await mockApi(page, { login: "ok" });
  await page.emulateMedia({ reducedMotion: motion });
  await page.goto("/#/");
  await page.evaluate(() => document.fonts.ready);
  const map = page.getByRole("img", { name: /Map of India/ });
  await expect(map).toBeAttached();
  return { map, stage: map.locator(".."), panel: page.getByRole("tabpanel") };
};

const camera = (map) => map.locator("g").first().getAttribute("transform");

const GROUPS = [
  ["Kokborok", ["Kokborok"]],
  ["Bengali", ["Sylheti", "Khas Bangla", "Noakhali", "Chittagonian", "Cumilla"]],
  [
    "Other languages",
    [
      "Bishnupriya",
      "Darlong",
      "Reang",
      "Mizo",
      "Manipuri",
      "Orang",
      "Chakma",
      "Halam",
      "Garo",
      "Jamatia",
      "Uchai",
      "Mog",
      "Noatia",
      "Kuki",
    ],
  ],
];
const UNPLACED = ["Cumilla", "Kuki"];

// What is on screen, read from the computed styles: the places that are fully lit, and where the pointer ends.
const onMap = (map) =>
  map.evaluate((svg) => {
    const lit = [...svg.querySelectorAll("[data-glow]")].filter((n) => getComputedStyle(n).opacity === "1");
    const line = [...svg.querySelectorAll(":scope > path")].pop();
    const pin = [...svg.querySelectorAll(":scope > circle")].pop();
    const box = svg.getBoundingClientRect();
    const end = line.getAttribute("d") ? line.getPointAtLength(line.getTotalLength()) : null;
    return {
      stop: svg.getAttribute("data-stop"),
      lit: [...new Set(lit.map((n) => n.getAttribute("data-glow")))],
      pin: getComputedStyle(pin).opacity === "1" ? [+pin.getAttribute("cx"), +pin.getAttribute("cy")] : null,
      end: end && [end.x + box.left, end.y + box.top],
      size: [box.width, box.height],
    };
  });

test("every language, chosen by hand, is the one on the map, on the card, in the list and in the tabs", async ({
  page,
}) => {
  const { map, panel } = await open(page, "reduce");
  const seen = new Set();
  for (const [group, names] of GROUPS) {
    const tab = page.getByRole("tab", { name: new RegExp(`^${group}`) });
    await tab.click();
    for (const name of names) {
      if (names.length > 1) {
        const button = panel.getByRole("button", { name, exact: true });
        await button.click();
        await expect(button).toHaveAttribute("aria-current", "true");
        await expect(panel.locator('[aria-current="true"]')).toHaveCount(1);
      }
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tab", { selected: true })).toHaveCount(1);
      await expect(panel.getByRole("heading", { level: 2 })).toHaveText(name);
      const placed = !UNPLACED.includes(name);
      await expect.poll(async () => (await onMap(map)).lit.length, { message: name }).toBe(placed ? 1 : 0);
      const state = await onMap(map);
      seen.add(state.stop);
      if (placed) {
        expect(state.lit, name).toEqual([state.stop]);
        // The pointer starts on the map and ends at the card.
        expect(state.pin[0], name).toBeGreaterThan(0);
        expect(state.pin[0], name).toBeLessThan(state.size[0]);
        expect(state.pin[1], name).toBeGreaterThan(0);
        expect(state.pin[1], name).toBeLessThan(state.size[1]);
        const card = await panel.locator("[data-card]").locator("..").boundingBox();
        const [x, y] = state.end;
        const atSide = Math.abs(x - card.x) <= 1.5 && y > card.y && y < card.y + card.height;
        const atTop = Math.abs(y - card.y) <= 1.5 && x > card.x && x < card.x + card.width;
        expect(atSide || atTop, `${name}: ${x},${y} touches the card`).toBe(true);
      } else {
        expect(state.pin, name).toBeNull();
      }
    }
  }
  expect(seen.size).toBe(20);
});

test("the names do not move as the language changes within a tab", async ({ page }) => {
  const { panel } = await open(page, "reduce");
  for (const [group, names] of GROUPS.slice(1)) {
    await page.getByRole("tab", { name: new RegExp(`^${group}`) }).click();
    const list = panel.getByRole("list", { name: /dialects|Other/ });
    const top = () => list.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const first = await top();
    for (const name of names) {
      await panel.getByRole("button", { name, exact: true }).click();
      expect(await top(), name).toBe(first);
    }
  }
});

test("with reduced motion the map is one still picture of Kokborok, with no tour control", async ({ page }) => {
  const { map, stage } = await open(page, "reduce");
  await expect(stage).toHaveAttribute("data-state", "still");
  await expect(map).toHaveAttribute("data-view", "tripura");
  await expect(map).toHaveAttribute("data-stop", "trp");
  await expect(page.getByRole("button", { name: /the tour/ })).toHaveCount(0);
  const before = await camera(map);
  await page.waitForTimeout(1500);
  expect(await camera(map)).toBe(before);
  await expect(map).toHaveAttribute("data-stop", "trp");
});

test("the tour zooms from India to Tripura, moves on, pauses, plays and replays from India", async ({ page }) => {
  test.setTimeout(60000);
  const { map, stage, panel } = await open(page, "no-preference");
  // On a short phone screen the map may start below the fold.
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-state", "playing");
  // The control holds a small icon beside its word, on the map's stage (narrow screens) or under it.
  const icon = await page.getByRole("button", { name: "Pause the tour" }).locator("svg").boundingBox();
  expect(icon.width).toBeLessThanOrEqual(24);
  expect(icon.height).toBeLessThanOrEqual(24);
  await expect(map).toHaveAttribute("data-view", "india");
  await expect(map).not.toHaveAttribute("data-stop", /./);
  const india = await camera(map);
  await expect.poll(() => camera(map)).not.toBe(india);
  await expect(map).toHaveAttribute("data-stop", "trp", { timeout: 10000 });
  await expect(map).toHaveAttribute("data-view", "tripura");
  await expect(map).toHaveAttribute("data-stop", "syl", { timeout: 12000 });
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Sylheti");

  await page.getByRole("button", { name: "Pause the tour" }).click();
  await expect(stage).toHaveAttribute("data-state", "paused");
  await page.waitForTimeout(2500);
  await expect(map).toHaveAttribute("data-stop", "syl");

  await page.getByRole("button", { name: "Play the tour" }).click();
  await expect(map).toHaveAttribute("data-stop", "bn-x-agartala", { timeout: 5000 });
  await expect(panel.getByRole("button", { name: "Khas Bangla" })).toHaveAttribute("aria-current", "true");

  // The last tab, played to its end.
  await page.getByRole("tab", { name: /^Other/ }).click();
  await expect(stage).toHaveAttribute("data-state", "done", { timeout: 30000 });
  await expect(map).toHaveAttribute("data-stop", "x-kuki");
  await page.getByRole("button", { name: "Replay the tour from India" }).click();
  await expect(stage).toHaveAttribute("data-state", "playing");
  await expect(map).toHaveAttribute("data-view", "india");
  await expect.poll(() => camera(map)).toBe(india);
});

test("the keyboard reaches the tabs, the names and the card", async ({ page }) => {
  const { panel } = await open(page, "reduce");
  await page.getByRole("tab", { name: /^Kokborok/ }).focus();
  await page.keyboard.press("ArrowRight");
  const bengali = page.getByRole("tab", { name: /^Bengali/ });
  await expect(bengali).toBeFocused();
  await expect(bengali).toHaveAttribute("aria-selected", "true");
  // One tab stop for the three tabs: Tab leaves them.
  await page.keyboard.press("Tab");
  if (await page.getByRole("tab", { selected: true }).evaluate((el) => el === document.activeElement)) {
    throw new Error("focus did not leave the tabs");
  }
  const noakhali = panel.getByRole("button", { name: "Noakhali" });
  await noakhali.focus();
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Noakhali");
  await expect(noakhali).toBeFocused();
  await expect(panel).toHaveAttribute("aria-labelledby", await bengali.getAttribute("id"));
});

test("keyboard focus on a name holds the tour, so the name is not taken away", async ({ page }) => {
  const { stage, panel } = await open(page, "no-preference");
  await page.getByRole("tab", { name: /^Bengali/ }).click();
  await expect(stage).toHaveAttribute("data-state", "playing");
  // Pressing on the card to read it does not stop the tour.
  await panel.getByRole("heading", { level: 2 }).click();
  await expect(stage).toHaveAttribute("data-state", "playing");
  const cumilla = panel.getByRole("button", { name: "Cumilla" });
  await cumilla.focus();
  await expect(stage).toHaveAttribute("data-state", "paused");
  await page.waitForTimeout(2500);
  await expect(cumilla).toBeFocused();
});

test("the first screen has no axe violations, on every tab", async ({ page }) => {
  await open(page, "reduce");
  const analyze = () => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  for (const [group] of GROUPS) {
    await page.getByRole("tab", { name: new RegExp(`^${group}`) }).click();
    expect((await analyze()).violations, group).toEqual([]);
  }
});
