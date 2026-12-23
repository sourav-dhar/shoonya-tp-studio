// The app's own row of buttons above a labelling screen (Next, Draft, Revise, Accept...). Its buttons are 160 px wide
// at least, so five of them wrap when the window is narrow: every one must still be on the screen with nothing over it.
const { test, expect } = require("@playwright/test");
const { openScreen, textarea, annotationOf, TRANSLATION } = require("./support/annotationScreen");

const line = (id, completed_by, annotation_type, annotation_status, parent_annotation) =>
  annotationOf(id, {
    completed_by,
    annotation_type,
    annotation_status,
    parent_annotation,
    result: [textarea("output_text", "t1", ["a"], "input_text")],
  });

const SCREENS = [
  ["annotator", { screen: "task", role: 1, stage: 1 }, () => [line(21, 1, 1, "draft", null)]],
  ["reviewer", { screen: "review", role: 2, stage: 2 }, () => [line(21, 2, 1, "labeled", null), line(22, 1, 2, "draft", 21)]],
  [
    "super checker",
    { screen: "SuperChecker", role: 3, stage: 3, task: { revision_loop_count: { super_check_count: 0 } } },
    () => [line(21, 2, 1, "labeled", null), line(22, 3, 2, "accepted", 21), line(23, 1, 3, "draft", 22)],
  ],
  ["all tasks", { screen: "Alltask", role: 5, stage: 1 }, () => [line(21, 1, 1, "draft", null)]],
];
const WIDTHS = [360, 480, 600, 601, 700, 768, 880, 900, 1024, 1440];

for (const [name, screen, rows] of SCREENS) {
  test(`${name}: every button above the task can be pressed, from a phone to a desktop`, async ({ page }) => {
    await openScreen(page, {
      ...screen,
      type: "TranslationEditing",
      config: TRANSLATION,
      project: { tgt_language: "Bengali" },
      data: { machine_translation: "" },
      rows: rows(),
    });
    const buttons = page.locator("div.lsf-controls:not(.label-studio-root *) button");
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      expect(await buttons.count()).toBeGreaterThanOrEqual(2);
      for (const button of await buttons.all()) {
        await button.scrollIntoViewIfNeeded();
        const cut = await button.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const row = el.closest("div.lsf-controls").getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return {
            outside: Math.round(Math.max(row.left - r.left, r.right - row.right, r.right - window.innerWidth, 0)),
            below: Math.round(Math.max(r.bottom - row.bottom, 0)),
            covered: !el.contains(hit),
            // the label fits its button
            label: Math.max(el.scrollWidth - el.clientWidth - 1, 0),
          };
        });
        expect(cut, `${await button.textContent()} at ${width}`).toEqual({ outside: 0, below: 0, covered: false, label: 0 });
      }
    }
  });
}
