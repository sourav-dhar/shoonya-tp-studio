// Shift+D, Shift+V and Shift+F insert formula marks in OCR projects. Everywhere else they are capital letters.
const { test, expect } = require("@playwright/test");
const {
  openScreen,
  button,
  textarea,
  annotationOf,
  TRANSLATION,
} = require("./support/annotationScreen");

const saved = () => [textarea("output_text", "t1", ["old"], "input_text")];
const chain = () => [
  annotationOf(21, { completed_by: 2, result: saved() }),
  annotationOf(22, { completed_by: 1, annotation_type: 2, annotation_status: "draft", parent_annotation: 21, result: saved() }),
  annotationOf(23, { completed_by: 1, annotation_type: 3, annotation_status: "draft", parent_annotation: 22, result: saved() }),
];

const SCREENS = {
  annotator: { screen: "task", role: 1, stage: 1, rows: () => [annotationOf(21, { completed_by: 1, annotation_status: "draft", result: saved() })] },
  reviewer: { screen: "review", role: 2, stage: 2, rows: () => chain().slice(0, 2) },
  "super checker": { screen: "SuperChecker", role: 3, stage: 3, rows: chain },
};

const CAPITALS = ["Shift+D", "a", "v", "Space", "Shift+V", "i", "Space", "Shift+F", "o"];

async function type(page, target) {
  await target.click();
  for (const key of CAPITALS) await page.keyboard.press(key);
}

async function open(page, { screen, role, stage, rows }, type_, extra = {}) {
  await openScreen(page, { screen, role, stage, rows: rows(), type: type_, config: TRANSLATION, ...extra });
  // The screens look for editors to watch once a second.
  await page.waitForTimeout(1200);
}

async function openNotes(page) {
  await button(page, "Notes").click();
  return page.locator('.ql-editor[contenteditable="true"]:visible').first();
}

for (const [name, setup] of Object.entries(SCREENS)) {
  test(`${name}, translation project: typed capitals stay capitals in the answer box and in Notes`, async ({ page }) => {
    await open(page, setup, "TranslationEditing");
    const box = page.locator("textarea:visible").first();
    await box.click();
    await box.fill("");
    await type(page, box);
    await expect(box).toHaveValue("Dav Vi Fo");

    const notes = await openNotes(page);
    await notes.click();
    await notes.fill("");
    await type(page, notes);
    await expect(notes).toHaveText("Dav Vi Fo");
  });

  test(`${name}, OCR project: the shortcuts still insert the marks`, async ({ page }) => {
    // The OCR screens of the reviewer and the super checker load their own config; Notes is an editor on all three.
    await page.route("https://img.test/**", (route) => route.abort());
    await open(page, setup, "OCRTranscriptionEditing");
    const notes = await openNotes(page);
    await type(page, notes);
    await expect(notes).toContainText("\\dropcap{}av \\sqrt{}i \\footnote{}o");
  });
}

const box = { x: 10, y: 10, width: 50, height: 30, rotation: 0 };
const region = (from_name, type_, value) => ({
  id: "r1",
  from_name,
  to_name: "image_url",
  type: type_,
  origin: "manual",
  image_rotation: 0,
  original_width: 200,
  original_height: 100,
  value: { ...box, ...value },
});
const IMAGE = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="white"/></svg>`;

test("annotator, OCR project: the shortcuts still insert the marks in a region's text box", async ({ page }) => {
  await page.route("https://img.test/**", (route) => route.fulfill({ status: 200, contentType: "image/svg+xml", body: IMAGE }));
  const result = [
    region("annotation_bboxes", "rectangle", {}),
    region("annotation_labels", "labels", { labels: ["paragraph"] }),
    region("ocr_transcribed_json", "textarea", { text: ["old"] }),
  ];
  await openScreen(page, {
    type: "OCRTranscriptionEditing",
    rows: [annotationOf(21, { completed_by: 1, annotation_status: "draft", result })],
    fixtures: { "POST /data/dataitems/get_data_items": { results: [{}] } },
  });
  // pick the region in the side panel, then type in its text box
  await page.getByText("paragraph", { exact: true }).last().click();
  await page.waitForTimeout(1500);
  await page.locator(".lsf-main-view .anticon-edit, .lsf-editor .anticon-edit").first().click();
  const text = page.locator("textarea:focus");
  await expect(text).toHaveValue("old");
  // the screens look for editors to watch once a second
  await page.waitForTimeout(1200);
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+D");
  await expect(text).toHaveValue("old\\dropcap{}");
});
