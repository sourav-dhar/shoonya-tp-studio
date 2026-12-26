// Voice typing on the annotator screen (the e2e build has REACT_APP_VOICE_LAB=1), with a fake recognizer: what is
// inserted into Label Studio's box is what Draft, Update, Submit and auto-save send.
const { test, expect } = require("@playwright/test");
const {
  openScreen,
  answers,
  button,
  hideTab,
  annotationOf,
  textarea,
} = require("./support/annotationScreen");
const { TRANSLATION_CONFIGS } = require("./support/lsfFixtures");
const { stubSpeechRecognition } = require("./support/voiceStubs");

const DATA = { input_text: "I am going home.", machine_translation: "", output_language: "Bengali" };
const line = (text) => [textarea("output_text", "t1", [text], "input_text")];
const mine = (text) => annotationOf(21, { completed_by: 1, annotation_status: "draft", result: line(text) });

const open = async (page, { language = "Bengali", ...options } = {}) => {
  await page.addInitScript(stubSpeechRecognition);
  return openScreen(page, {
    type: "MonolingualTranslation",
    config: TRANSLATION_CONFIGS.MonolingualTranslation,
    project: { tgt_language: language },
    data: { ...DATA, output_language: language },
    rows: [],
    ...options,
  });
};

const box = (page) => page.locator(".lsf-main-view textarea:visible, .lsf-editor textarea:visible").first();
const voice = (page) => page.getByRole("region", { name: "Voice typing" });
const mic = (page) => voice(page).getByRole("button", { name: /Voice typing in|Stop listening|not available/ });
const draft = (page) => page.getByTestId("voice-draft");
const insert = (page) => voice(page).getByRole("button", { name: "Insert" });
const say = (page, text, isFinal = true) => page.evaluate(([t, f]) => window.__say(t, f), [text, isFinal]);
const textOf = (write) => answers(write).output_text;

async function dictate(page, text) {
  await mic(page).click();
  await say(page, text);
  await mic(page).click();
  await expect(draft(page)).toBeVisible();
}

test("a fresh task: the draft stays outside the box until Insert, and Submit posts it", async ({ page }) => {
  const { writes } = await open(page);
  // Under the text box, in the same column.
  const [field, panel] = [await box(page).boundingBox(), await voice(page).boundingBox()];
  expect(panel.y).toBeGreaterThan(field.y);
  expect(Math.abs(panel.x - field.x)).toBeLessThan(20);
  await expect(voice(page).getByText("Chrome sends your voice to Google to turn it into text.")).toBeVisible();
  await mic(page).click();
  await expect(mic(page)).toHaveAccessibleName("Stop listening");
  expect(await page.evaluate(() => window.__speech.lang)).toBe("bn-IN");
  await say(page, "আমি বাড়ি", false);
  await expect(page.getByTestId("voice-interim")).toHaveText("আমি বাড়ি");
  await say(page, "আমি বাড়ি যাচ্ছি।");
  await mic(page).click();
  await expect(draft(page)).toHaveText("আমি বাড়ি যাচ্ছি।");
  await expect(box(page)).toHaveValue("");
  await insert(page).click();
  await expect(box(page)).toHaveValue("আমি বাড়ি যাচ্ছি।");
  await expect(draft(page)).toHaveCount(0);
  await button(page, "Submit").click();
  await expect.poll(() => writes().length).toBeGreaterThan(0);
  expect(writes()[0]).toMatchObject({ method: "POST", path: "/annotation/" });
  expect(textOf(writes()[0])).toEqual(["আমি বাড়ি যাচ্ছি।"]);
});

test("a saved line: the words go to the end of it, and Update sends them", async ({ page }) => {
  const { writes } = await open(page, { rows: [mine("আমি")] });
  await dictate(page, "বাড়ি যাই");
  await insert(page).click();
  await expect(box(page)).toHaveValue("আমি বাড়ি যাই");
  await button(page, "Update").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0]).toMatchObject({ method: "PATCH", path: "/annotation/21/" });
  expect(textOf(writes()[0])).toEqual(["আমি বাড়ি যাই"]);
});

test("selected words are replaced, and auto-save sends the line once it was left", async ({ page }) => {
  const { writes } = await open(page, { rows: [mine("আমি স্কুলে যাই")] });
  await box(page).click();
  // Arrow keys move by Bengali letter groups, so the word is selected by its place in the text.
  await box(page).evaluate((el) => el.setSelectionRange(el.value.indexOf("স্কুলে"), el.value.indexOf(" যাই")));
  await dictate(page, "বাড়ি");
  await insert(page).click();
  await expect(box(page)).toHaveValue("আমি বাড়ি যাই");
  await box(page).blur();
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0]).toMatchObject({ auto_save: true });
  expect(textOf(writes()[0])).toEqual(["আমি বাড়ি যাই"]);
});

test("Edit, then Insert, then Draft", async ({ page }) => {
  const { writes } = await open(page);
  await dictate(page, "ভুল কথা");
  await voice(page).getByRole("button", { name: "Edit" }).click();
  await voice(page).getByRole("textbox", { name: "Dictated text" }).fill("ঠিক কথা");
  await insert(page).click();
  await expect(box(page)).toHaveValue("ঠিক কথা");
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(textOf(writes()[0])).toEqual(["ঠিক কথা"]);
});

test("Discard leaves the box and the saved answer alone", async ({ page }) => {
  const { writes } = await open(page, { rows: [mine("আমি")] });
  await dictate(page, "অন্য কথা");
  await voice(page).getByRole("button", { name: "Discard" }).click();
  await expect(draft(page)).toHaveCount(0);
  await expect(box(page)).toHaveValue("আমি");
  expect(writes()).toEqual([]);
});

// Label Studio takes Enter away from buttons and listens on the document for its shortcuts (macOS alt+enter skips).
test("by keyboard: start, stop and insert, with no Label Studio shortcut firing", async ({ page }) => {
  const { writes } = await open(page);
  await mic(page).focus();
  await page.keyboard.press("Enter");
  await expect(mic(page)).toHaveAccessibleName("Stop listening");
  await say(page, "নমস্কার");
  // Label Studio's shortcuts for submit and skip: pressed on our button, they reach nothing.
  await page.keyboard.press("Control+Enter");
  await page.keyboard.press("Control+Space");
  await page.keyboard.press("Enter");
  await expect(draft(page)).toHaveText("নমস্কার");
  await insert(page).focus();
  await page.keyboard.press("Enter");
  await expect(box(page)).toHaveValue("নমস্কার");
  await expect(box(page)).toBeFocused();
  expect(writes()).toEqual([]);
});

test("Khas Bangla: the button says voice typing is not available yet, and nothing listens", async ({ page }) => {
  await open(page, { language: "Khas Bangla" });
  await expect(voice(page).getByText("Voice typing is not available yet for Khas Bangla.")).toBeVisible();
  await expect(mic(page)).toHaveAttribute("aria-disabled", "true");
  await mic(page).click({ force: true });
  expect(await page.evaluate(() => window.__speech.starts)).toBe(0);
});

const FORM = `<View>
  <Text name="f_text" value="$f_text"/>
  <Header value="Summary"/>
  <TextArea name="q_summary" toName="f_text" rows="2" maxSubmissions="1" editable="true" transcription="true"/>
  <Header value="Note"/>
  <TextArea name="q_note" toName="f_text" rows="2" maxSubmissions="1" editable="true" transcription="true"/>
</View>`;

// Whether the voice panel is in the same block of the form as this box.
const beside = (page, name) =>
  page.evaluate((n) => {
    const block = document.querySelector(`textarea[name="${n}"]`).closest("form").parentElement;
    return block.contains(document.querySelector('[data-testid="voice-bar"]'));
  }, name);

test("a custom form: the microphone moves to the text question the person clicked, and writes there", async ({ page }) => {
  const { writes } = await open(page, {
    type: "CustomAnnotation",
    config: FORM,
    data: { f_text: "A short story.", output_language: "Bengali" },
  });
  expect(await beside(page, "q_summary")).toBe(true);
  await dictate(page, "ছোট টীকা");
  await page.locator('textarea[name="q_note"]').click();
  await expect.poll(() => beside(page, "q_note")).toBe(true);
  await insert(page).click();
  await expect(page.locator('textarea[name="q_note"]')).toHaveValue("ছোট টীকা");
  await expect(page.locator('textarea[name="q_summary"]')).toHaveValue("");
  await button(page, "Submit").click();
  await expect.poll(() => writes().length).toBeGreaterThan(0);
  expect(answers(writes()[0])).toEqual({ q_note: ["ছোট টীকা"] });
});

// Label Studio draws the box anew after Add: the microphone and a waiting draft stay with it.
test("after Add the panel is under the new line, with the draft still waiting", async ({ page }) => {
  const { writes } = await open(page);
  await box(page).click();
  await page.keyboard.type("ok", { delay: 15 });
  await dictate(page, "বাড়ি");
  await button(page, "Add").click();
  await expect(page.locator('[data-testid="textarea-region"]')).toBeVisible();
  await expect(draft(page)).toHaveText("বাড়ি");
  const below = async () => (await voice(page).boundingBox()).y > (await box(page).boundingBox()).y;
  await expect.poll(below).toBe(true);
  await insert(page).click();
  await button(page, "Submit").click();
  await expect.poll(() => writes().length).toBeGreaterThan(0);
  expect(textOf(writes()[0])[0]).toContain("বাড়ি");
});
