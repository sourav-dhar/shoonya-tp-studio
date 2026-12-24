// No control is drawn in the blue of the old Shoonya look: the header, the labelling screens and Label Studio's own
// controls (its sheet and Ant Design's are injected as they load, so only the drawn page shows what wins) use the theme.
const { test, expect } = require("@playwright/test");
const { openScreen, annotationOf, textarea, button, AUDITING, TRANSLATION } = require("./support/annotationScreen");

const FOREST = "rgb(15, 76, 58)";
const FOREST_DEEP = "rgb(10, 54, 41)";

// Every blue drawn by a visible element or its ::before / ::after: "tag.class property colour".
function bluesOnScreen() {
  const colours = (value) =>
    [...value.matchAll(/rgba?\(([^)]+)\)/g)].map((m) => m[1].split(/[ ,/]+/).filter(Boolean).map(Number));
  const isBlue = ([r, g, b, a = 1]) => {
    const [max, min] = [Math.max(r, g, b) / 255, Math.min(r, g, b) / 255];
    const d = max - min;
    const l = (max + min) / 2;
    if (a < 0.08 || d < 0.05 || l <= 0.08 || l >= 0.97 || d / (1 - Math.abs(2 * l - 1)) < 0.3) return false;
    const [R, G, B] = [r / 255, g / 255, b / 255];
    const sector = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
    const hue = (sector * 60 + 360) % 360;
    return hue >= 195 && hue <= 265;
  };
  const found = new Set();
  for (const el of document.querySelectorAll("body *")) {
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height || getComputedStyle(el).visibility === "hidden") continue;
    for (const pseudo of [null, "::before", "::after"]) {
      const s = getComputedStyle(el, pseudo);
      if (pseudo && (s.content === "none" || s.content === "normal")) continue;
      if (s.opacity === "0" || s.display === "none") continue;
      const drawn = [["background", s.backgroundColor], ["gradient", s.backgroundImage]];
      if (!pseudo && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) drawn.push(["text", s.color]);
      for (const side of ["Top", "Right", "Bottom", "Left"]) {
        if (parseFloat(s[`border${side}Width`]) && s[`border${side}Style`] !== "none") drawn.push(["border", s[`border${side}Color`]]);
      }
      if (s.outlineStyle !== "none") drawn.push(["outline", s.outlineColor]);
      if (s.boxShadow !== "none") drawn.push(["shadow", s.boxShadow]);
      for (const [property, value] of drawn) {
        for (const colour of colours(value)) {
          const name = `${el.tagName.toLowerCase()}.${String(el.getAttribute("class") || "").split(" ").slice(0, 3).join(".")}`;
          if (isBlue(colour)) found.add(`${name}${pseudo || ""} ${property} rgb(${colour.join(",")})`);
        }
      }
    }
  }
  return [...found];
}

// Colours change over a transition: they are read once these are switched off.
async function blues(page) {
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important}" });
  return page.evaluate(bluesOnScreen);
}

const saved = (id, completed_by, annotation_type, annotation_status, parent_annotation) =>
  annotationOf(id, {
    completed_by,
    annotation_type,
    annotation_status,
    parent_annotation,
    result: [textarea("output_text", "t1", ["a"], "input_text")],
  });

const translation = (screen, rows) => ({
  ...screen,
  type: "TranslationEditing",
  config: TRANSLATION,
  project: { tgt_language: "Bengali" },
  data: { machine_translation: "" },
  rows,
});

test("the Update button beside Skip and the initial in the header are the theme's green", async ({ page }) => {
  await openScreen(page, translation({ screen: "task", role: 1, stage: 1 }, [saved(21, 1, 1, "labeled", null)]));
  await expect(button(page, "Skip")).toBeVisible();
  await expect(button(page, "Update")).toHaveCSS("background-color", FOREST);
  await expect(page.locator("header .MuiAvatar-root")).toHaveCSS("background-color", FOREST_DEEP);
  await button(page, "Update").hover();
  await expect(button(page, "Update")).toHaveCSS("background-color", FOREST_DEEP);
});

const SCREENS = [
  ["annotator", { screen: "task", role: 1, stage: 1 }, () => [saved(21, 1, 1, "labeled", null)]],
  ["reviewer", { screen: "review", role: 2, stage: 2 }, () => [saved(21, 2, 1, "labeled", null), saved(22, 1, 2, "draft", 21)]],
  [
    "super checker",
    { screen: "SuperChecker", role: 3, stage: 3, task: { revision_loop_count: { super_check_count: 0 } } },
    () => [saved(21, 2, 1, "labeled", null), saved(22, 3, 2, "accepted", 21), saved(23, 1, 3, "draft", 22)],
  ],
  ["all tasks", { screen: "Alltask", role: 5, stage: 1 }, () => [saved(21, 1, 1, "draft", null)]],
];

for (const [name, screen, rows] of SCREENS) {
  test(`${name}: nothing on the labelling screen is blue, the answer box with the cursor in it included`, async ({ page }) => {
    await openScreen(page, translation(screen, rows()));
    await page.locator("textarea").first().focus();
    expect(await blues(page)).toEqual([]);
  });
}

test("Label Studio's Add button, ticked box, chosen option and hovered button are not blue", async ({ page }) => {
  await openScreen(page, {
    config: AUDITING,
    rows: [annotationOf(21, { completed_by: 1, annotation_type: 1, annotation_status: "labeled", result: [] })],
  });
  await page.locator(".ant-checkbox-wrapper").filter({ hasText: "Other" }).click();
  await page.locator(".ant-radio-wrapper").filter({ hasText: "Needs fixing" }).click();
  await expect(page.locator(".ant-checkbox-checked .ant-checkbox-inner")).toHaveCSS("background-color", FOREST);
  const add = page.locator("button.ant-btn-primary").first();
  await expect(add).toHaveCSS("background-color", FOREST);
  await add.hover();
  expect(await blues(page)).toEqual([]);
});
