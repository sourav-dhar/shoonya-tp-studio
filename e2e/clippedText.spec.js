// Long Bengali and Hindi text on the detail cards: all of it is reachable (wheel, touch, keyboard), no card cuts it
// off, and the logged-in pages need no sideways scroll. The desktop project walks the four widths, the mobile project
// is a touch phone at 360 px.
const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

const BENGALI = "এই প্রকল্পে ত্রিপুরার বাংলা উপভাষার বাক্যগুলি পড়ে প্রমিত বাংলার সঙ্গে মিলিয়ে দেখতে হবে। ";
const HINDI = "इस परियोजना में हर वाक्य को ध्यान से पढ़ें और वर्तनी की जाँच करें। ";
const END = "সমাপ্তি";
const LONG = (BENGALI + HINDI).repeat(8) + END;

const PROJECT = {
  id: 1,
  title: "উপভাষা যাচাই",
  description: LONG,
  project_type: "ContextualTranslationEditing",
  project_stage: 1,
  unassigned_task_count: 3,
  labeled_task_count: 2,
  reviewed_task_count: 1,
  is_published: true,
  annotators: [{ id: 1 }],
  tgt_language: "Bengali",
};
const DATASET = { instance_id: 1, instance_name: "উপভাষা তথ্যভাণ্ডার", description: LONG, dataset_type: "TranslationPair" };

const PAGES = [
  ["project", "/#/projects/1", { "GET /projects/1": PROJECT }],
  ["dataset", "/#/datasets/1", { "GET /data/instances/1": DATASET }],
];

const widthsOf = (testInfo) => (testInfo.project.name === "mobile" ? [360] : [1440, 1280, 768, 360]);

async function open(page, path, fixtures) {
  await mockApi(page, { fixtures });
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
  });
  await page.goto(path);
}

// The scrolling box of the description, named by the card's title.
const description = (page) => page.getByRole("group", { name: "Description" });

// Is the last word inside what the box shows now?
const endShows = (box) =>
  box.evaluate((el, end) => {
    const node = el.firstChild;
    const range = document.createRange();
    range.setStart(node, node.textContent.length - end.length);
    range.setEnd(node, node.textContent.length);
    const word = range.getBoundingClientRect();
    const view = el.getBoundingClientRect();
    const card = el.closest(".MuiCard-root").getBoundingClientRect();
    return word.top >= view.top - 1 && word.bottom <= view.bottom + 1 && view.bottom <= card.bottom + 1;
  }, END);

const toTop = (box) => box.evaluate((el) => (el.scrollTop = 0));
const scrolled = (box) => box.evaluate((el) => el.scrollTop);

for (const [name, path, fixtures] of PAGES) {
  test(`the ${name} description is all reachable: keyboard, wheel and touch`, async ({ page }, testInfo) => {
    await open(page, path, fixtures);
    for (const width of widthsOf(testInfo)) {
      await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
      const box = description(page);
      await expect(box).toContainText(END);
      await box.scrollIntoViewIfNeeded();
      await toTop(box);
      expect(await endShows(box)).toBe(false);

      await box.focus();
      await expect(box).toBeFocused();
      await page.keyboard.press("End");
      await expect.poll(() => endShows(box), { message: `keyboard at ${width}` }).toBe(true);

      await toTop(box);
      const { x, y, width: w, height: h } = await box.boundingBox();
      if (testInfo.project.name === "mobile") {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.synthesizeScrollGesture", {
          x: Math.round(x + w / 2),
          y: Math.round(y + h / 2),
          yDistance: -120,
          gestureSourceType: "touch",
        });
        await cdp.detach();
      } else {
        await page.mouse.move(x + w / 2, y + h / 2);
        await page.mouse.wheel(0, 120);
      }
      await expect.poll(() => scrolled(box), { message: `pointer at ${width}` }).toBeGreaterThan(0);
    }
  });

  test(`the ${name} page needs no sideways scroll`, async ({ page }, testInfo) => {
    await open(page, path, fixtures);
    for (const width of widthsOf(testInfo)) {
      await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
      await expect(description(page)).toContainText(END);
      await expect
        .poll(
          () =>
            page.evaluate(
              (width) => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, window.innerWidth) - width,
              width
            ),
          { message: `at ${width}` }
        )
        .toBeLessThanOrEqual(0);
    }
  });
}

test("a short value takes no tab stop", async ({ page }) => {
  await open(page, "/#/projects/1", { "GET /projects/1": { ...PROJECT, description: "ছোট বিবরণ" } });
  await expect(page.getByText("ছোট বিবরণ")).toBeVisible();
  await expect(description(page)).toHaveCount(0);
});

// Going on to a labelling screen hides the cards while that screen's code loads.
test("leaving the project page for a task raises no error", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, "/#/projects/1", { "GET /projects/1": PROJECT });
  await expect(description(page)).toContainText(END);
  await page.route("**/static/js/*.chunk.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  await page.evaluate(() => (window.location.hash = "#/projects/1/task/5"));
  await page.waitForTimeout(2000);
  expect(errors.filter((message) => message.includes("scrollHeight"))).toEqual([]);
});
