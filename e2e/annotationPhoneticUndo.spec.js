// The browser's own undo and redo keep working on a box that types phonetically: a selection typed over by mistake
// comes back, and what Draft then sends is the saved text again.
const { test, expect } = require("@playwright/test");
const { openScreen, answers, button, annotationOf, textarea, TRANSLATION } = require("./support/annotationScreen");

const ORIGINAL = "এটি একটি দীর্ঘ অনুবাদ যা আগে সেভ করা ছিল।";

async function open(page, lang = "Bengali") {
  const result = [textarea("output_text", "t1", [ORIGINAL], "input_text")];
  const screen = await openScreen(page, {
    type: "TranslationEditing",
    config: TRANSLATION,
    project: { tgt_language: lang },
    data: { machine_translation: "", output_language: "Bengali" },
    rows: [annotationOf(21, { completed_by: 1, annotation_status: "draft", result })],
  });
  const box = page.locator(".lsf-main-view textarea:visible, .lsf-editor textarea:visible").first();
  await box.click();
  return { ...screen, box };
}

const undo = (page) => page.keyboard.press("ControlOrMeta+z");
const redo = (page) => page.keyboard.press("ControlOrMeta+Shift+z");

// Presses until the box holds `wanted`; a handful of presses at most.
async function pressUntil(page, box, press, wanted) {
  const seen = [await box.inputValue()];
  for (let i = 0; i < 40 && seen[seen.length - 1] !== wanted; i += 1) {
    await press(page);
    seen.push(await box.inputValue());
  }
  expect(seen[seen.length - 1], seen.join(" <- ")).toBe(wanted);
  return seen;
}

test("select all, one letter by mistake: two presses of undo bring the text back, and redo redoes", async ({ page }) => {
  const { box, writes } = await open(page);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("k", { delay: 15 });
  await expect(box).toHaveValue("ক");
  await undo(page);
  await expect(box).toHaveValue("k");
  await undo(page);
  await expect(box).toHaveValue(ORIGINAL);
  await redo(page);
  await expect(box).toHaveValue("k");
  await redo(page);
  await expect(box).toHaveValue("ক");
  await undo(page);
  await undo(page);
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(answers(writes()[0]).output_text).toEqual([ORIGINAL]);
});

test("a selected word retyped: undo walks back to the saved text", async ({ page }) => {
  const { box } = await open(page);
  await box.evaluate((el) => el.setSelectionRange(0, 3));
  await page.keyboard.type("ami ", { delay: 15 });
  await expect(box).toHaveValue(`আমি ${ORIGINAL.slice(3)}`);
  await pressUntil(page, box, undo, ORIGINAL);
});

test("words added at the end: the first undo gives Roman letters, further undo reaches the saved text", async ({ page }) => {
  const { box } = await open(page);
  await box.evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
  await page.keyboard.type(" ami jai", { delay: 15 });
  await expect(box).toHaveValue(`${ORIGINAL} আমি জাই`);
  await undo(page);
  await expect(box).toHaveValue(`${ORIGINAL} আমি jai`);
  await pressUntil(page, box, undo, ORIGINAL);
  await pressUntil(page, box, redo, `${ORIGINAL} আমি জাই`);
});

test("after Backspace inside a word, undo and redo still work", async ({ page }) => {
  const { box } = await open(page);
  await box.evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
  await page.keyboard.type(" kha", { delay: 15 });
  await page.keyboard.press("Backspace");
  await expect(box).toHaveValue(`${ORIGINAL} খ`);
  await pressUntil(page, box, undo, ORIGINAL);
});

test("an OCR project in Bengali: Shift+D, V and F type letters while phonetic typing is on", async ({ page }) => {
  const result = [textarea("output_text", "t1", ["আমি"], "input_text")];
  await openScreen(page, {
    type: "OCRTranscription",
    config: TRANSLATION,
    project: { tgt_language: "Bengali" },
    data: { machine_translation: "", output_language: "Bengali" },
    rows: [annotationOf(21, { completed_by: 1, annotation_status: "draft", result })],
  });
  // The screens look for editors to watch once a second.
  await page.waitForTimeout(1200);
  const box = page.locator("textarea:visible").first();
  await box.click();
  await box.evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
  for (const key of ["Space", "Shift+D", "a", "Space", "Shift+V", "a", "Space", "Shift+F", "a"]) {
    await page.keyboard.press(key);
  }
  await expect(box).toHaveValue("আমি ডা ভা ফা");
  await expect(box).toHaveAttribute("spellcheck", "false");
  // Switched off, the formula keys are formula keys again.
  await page.keyboard.press("Control+m");
  await page.keyboard.press("Space");
  await page.keyboard.press("Shift+F");
  await expect(box).toHaveValue("আমি ডা ভা ফা \\footnote{}");
});
