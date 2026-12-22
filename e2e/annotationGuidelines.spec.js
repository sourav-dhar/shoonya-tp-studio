// The panel "Guidelines and shortcuts" on the four labelling screens (card P2-4): there for custom forms only, plain
// text, remembered open or closed, a bottom sheet on phones, and no key pressed inside it answers the form.
const { test, expect } = require("@playwright/test");
const { openScreen, TICKS, choices, annotationOf } = require("./support/annotationScreen");
const { SCREENS, openGuided, toggle, closeButton, answer } = require("./support/guidelinesScreen");

const side = (page) => page.getByRole("complementary", { name: "Guidelines and shortcuts" });
const sheet = (page) => page.getByRole("dialog", { name: "Guidelines and shortcuts" });
const checked = /ant-checkbox-wrapper-checked/;
const PRESSES = ["y", "s", "d", "1", "2", "u", "Backspace", "Control+Enter", "Control+Backspace", "Control+z", "Alt+Enter", "Control+Space"];
const pressAll = async (page) => {
  for (const key of PRESSES) await page.keyboard.press(key);
  await page.waitForTimeout(500);
};
// How far the page scrolls sideways.
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const name of Object.keys(SCREENS)) {
  test(`${name}: the panel shows the instructions, the option help and the keys, HTML as text`, async ({ page }) => {
    const { asked } = await openGuided(page, name);
    await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
    await toggle(page).click();
    const panel = side(page);
    await expect(panel).toContainText("Read the dialect text next to its standard Bengali version.");
    await expect(panel).toContainText('<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>');
    await expect(panel.locator("img, script")).toHaveCount(0);
    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    await expect(panel).toContainText("It is not a dialect at all");
    await expect(panel).toContainText("Unnatural");
    await expect(panel.locator("kbd").filter({ hasText: /^y$/ })).toHaveCount(1);
    // the submit key is the annotator's only
    await expect(panel.locator("kbd").filter({ hasText: /^Ctrl\+Enter$/ })).toHaveCount(name === "annotator" ? 1 : 0);
    expect(asked).toEqual(["/projects/1/schema/"]);
  });

  test(`${name}: keys pressed inside the panel do not answer the form`, async ({ page }) => {
    const { writes, sent } = await openGuided(page, name);
    await toggle(page).click();
    // on the panel itself (it takes the focus), on its text, and on its close button
    await pressAll(page);
    await side(page).getByText("Judge the words, not the spelling.").click();
    await pressAll(page);
    await closeButton(page).focus();
    await pressAll(page);

    await expect(answer(page, "Yes")).not.toHaveClass(checked);
    await expect(answer(page, "Standard Bengali")).not.toHaveClass(checked);
    await expect(page.locator(".lsf-label_selected, .ant-tag-checkable-checked")).toHaveCount(0);
    expect([...writes(), ...sent]).toEqual([]);
  });

  test(`${name}: absent on a fixed project type, which asks for no schema`, async ({ page }) => {
    const asked = [];
    page.on("request", (request) => request.url().includes("/schema") && asked.push(request.url()));
    const { screen, role, stage, task, rows } = SCREENS[name];
    // left open on a custom project before
    await page.addInitScript(() => localStorage.setItem("shoonya.guidelines.open", "1"));
    await openScreen(page, {
      screen,
      role,
      stage,
      task,
      type: "TextAuditing",
      config: TICKS,
      rows: rows().map((r) => ({ ...r, result: [choices("issues", "i1", ["Other"])] })),
    });
    await expect(page.getByRole("button", { name: "Glossary" }).or(page.getByRole("button", { name: /^Notes/ })).first()).toBeVisible();
    await expect(toggle(page)).toHaveCount(0);
    await expect(side(page)).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).paddingRight)).toBe("0px");
    expect(asked).toEqual([]);
  });
}

test("outside the panel the keys answer the form as before, panel open or closed", async ({ page }) => {
  await openGuided(page);
  await toggle(page).click();
  await page.locator(".lsf-richtext__container").click();
  await page.keyboard.press("y");
  await expect(answer(page, "Yes")).toHaveClass(checked);

  await side(page).getByText("Judge the words, not the spelling.").click();
  await page.keyboard.press("Escape");
  await expect(side(page)).toHaveCount(0);
  await expect(toggle(page)).toBeFocused();
  await page.keyboard.press("s");
  await expect(answer(page, "Standard Bengali")).toHaveClass(checked);
});

test("open or closed is remembered, and an open panel does not cover the task or take the keys", async ({ page }) => {
  await openGuided(page);
  await toggle(page).click();
  await page.reload();
  await expect(side(page)).toBeVisible();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "true");

  // left open: the keys answer the form until the panel is used
  await page.locator(".lsf-editor").first().waitFor();
  await page.waitForTimeout(1500);
  await page.keyboard.press("y");
  await expect(answer(page, "Yes")).toHaveClass(checked);

  const panel = await page.locator(".MuiDrawer-paper").boundingBox();
  const header = await page.locator("header").first().boundingBox();
  const form = await page.locator(".label-studio-root").boundingBox();
  expect(form.x + form.width).toBeLessThanOrEqual(panel.x);
  expect(panel.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  await closeButton(page).click();
  await page.reload();
  await expect(toggle(page)).toHaveAttribute("aria-expanded", "false");
  await expect(side(page)).toHaveCount(0);
});

test("a project whose questions cannot be read says so, and one without questions shows nothing", async ({ page }) => {
  await openGuided(page, "annotator", { fixtures: { "GET /projects/1/schema": [] } });
  await toggle(page).click();
  await expect(side(page)).toContainText("The guidelines could not be loaded.");
  await page.route("http://api.test/projects/1/schema/", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: '{"message":"This project has no custom questions."}' })
  );
  await side(page).getByRole("button", { name: "Try again" }).click();
  await expect(toggle(page)).toHaveCount(0);
  await expect(side(page)).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

  for (const name of Object.keys(SCREENS)) {
    test(`${name}: a bottom sheet, whose keys do not answer the form`, async ({ page }) => {
      const { writes, sent } = await openGuided(page, name);
      const before = await sideways(page);
      await toggle(page).tap();
      const panel = sheet(page);
      await expect(panel).toContainText("Write the dialect as it is spoken");
      const box = await panel.boundingBox();
      expect(box.x).toBe(0);
      expect(box.width).toBe(360);
      expect(Math.round(box.y + box.height)).toBe(740);
      expect(box.height).toBeLessThanOrEqual(740 * 0.8);
      expect(await sideways(page)).toBe(before);

      await pressAll(page);
      await panel.getByText("Judge the words, not the spelling.").tap();
      await pressAll(page);
      expect([...writes(), ...sent]).toEqual([]);

      await page.keyboard.press("Escape");
      await expect(sheet(page)).toHaveCount(0);
      await expect(answer(page, "Yes")).not.toHaveClass(checked);
      await expect(answer(page, "Standard Bengali")).not.toHaveClass(checked);
    });
  }
});

test("another task of the same screen keeps one panel and reads the schema once", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("labelAll", "true"));
  const { asked } = await openGuided(page, "annotator", {
    fixtures: {
      "GET /task/6": { id: 6, data: { text: "Task six." }, task_status: "incomplete", annotation_users: [1], revision_loop_count: {} },
      "GET /task/6/annotations": () => [annotationOf(31, { task: 6, completed_by: 1, annotation_status: "draft" })],
      "GET /task/6/predictions": [],
      "POST /tasks/next/*": { id: 6 },
      "POST /projects/1/next/*": { id: 6 },
    },
  });
  await toggle(page).click();
  await expect(side(page)).toContainText("Judge the words");
  await page.locator("button").filter({ hasText: /^\s*Next\s*$/ }).click();
  await expect(page).toHaveURL(/\/task\/6$/);
  await expect(page.locator(".lsf-richtext__container")).toContainText("Task six.");
  await expect(toggle(page)).toHaveCount(1);
  await expect(side(page)).toContainText("Judge the words");
  expect(asked).toEqual(["/projects/1/schema/"]);
});
