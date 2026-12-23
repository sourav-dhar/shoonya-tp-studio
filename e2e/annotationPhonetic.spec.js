// Phonetic typing in Label Studio's translation box (production build, the npm Label Studio 1.4.0): what the box shows
// is what Draft, Update, Submit and auto-save send.
const { test, expect } = require("@playwright/test");
const {
  openScreen,
  answers,
  button,
  hideTab,
  annotationOf,
  textarea,
  TRANSLATION,
} = require("./support/annotationScreen");
const F = require("./support/customSchemaFixtures");

const BENGALI = { tgt_language: "Bengali" };
const DATA = { machine_translation: "", output_language: "Bengali" };
const line = (text) => [textarea("output_text", "t1", [text], "input_text")];
const mine = (text, extra = {}) =>
  annotationOf(21, { completed_by: 1, annotation_status: "draft", result: line(text), ...extra });

const open = (page, options = {}) =>
  openScreen(page, {
    type: "TranslationEditing",
    config: TRANSLATION,
    project: BENGALI,
    data: DATA,
    rows: [mine("আমি")],
    ...options,
  });

const box = (page) => page.locator(".lsf-main-view textarea:visible, .lsf-editor textarea:visible").first();
const bar = (page) => page.getByRole("group", { name: "Phonetic typing" });
const onSwitch = (page) => bar(page).getByRole("checkbox", { name: "Phonetic typing" });

// Keys as a keyboard sends them, one at a time.
const press = (page, text) => page.keyboard.type(text, { delay: 15 });

// The caret is put where a person would click: at the end of the line.
async function atEnd(page) {
  await box(page).click();
  await box(page).evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
}

const textOf = (write) => answers(write).output_text;

test("a committed line: Draft sends the converted text", async ({ page }) => {
  const { writes } = await open(page);
  await expect(onSwitch(page)).toBeChecked();
  await atEnd(page);
  await press(page, " tumi bhalO.");
  await expect(box(page)).toHaveValue("আমি তুমি ভালো।");
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0]).toMatchObject({ method: "PATCH", path: "/annotation/21/", annotation_status: "draft" });
  expect(textOf(writes()[0])).toEqual(["আমি তুমি ভালো।"]);
});

test("a committed line: Update sends the converted text, also straight after the last key", async ({ page }) => {
  const { writes } = await open(page);
  await atEnd(page);
  await press(page, " jai");
  await button(page, "Update").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(textOf(writes()[0])).toEqual(["আমি জাই"]);
});

test("auto-save sends the converted text once the line has been left", async ({ page }) => {
  const { writes } = await open(page);
  await atEnd(page);
  await press(page, " bari");
  await box(page).blur();
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0]).toMatchObject({ auto_save: true });
  expect(textOf(writes()[0])).toEqual(["আমি বারি"]);
});

test("a fresh task: the input's converted text is what Submit posts", async ({ page }) => {
  const { writes } = await open(page, { rows: [] });
  await box(page).click();
  await press(page, "ami bari jai.");
  await expect(box(page)).toHaveValue("আমি বারি জাই।");
  await button(page, "Submit").click();
  await expect.poll(() => writes().length).toBeGreaterThan(0);
  expect(writes()[0]).toMatchObject({ method: "POST", path: "/annotation/" });
  expect(textOf(writes()[0])).toEqual(["আমি বারি জাই।"]);
});

test("after Add the committed line keeps converting", async ({ page }) => {
  const { writes } = await open(page, { rows: [] });
  await box(page).click();
  await press(page, "ami");
  await button(page, "Add").click();
  await atEnd(page);
  await press(page, " jai");
  await expect(box(page)).toHaveValue("আমি জাই");
  await button(page, "Submit").click();
  await expect.poll(() => writes().length).toBeGreaterThan(0);
  expect(textOf(writes()[0])).toEqual(["আমি জাই"]);
});

test("typing in the middle of the line, Backspace and Ctrl+Z", async ({ page }) => {
  const { writes } = await open(page, { rows: [mine("আমি জাই")] });
  await box(page).click();
  await box(page).evaluate((el) => el.setSelectionRange(4, 4));
  await press(page, "barikh");
  await expect(box(page)).toHaveValue("আমি বারিখজাই");
  // One Roman key back inside the word being typed.
  await page.keyboard.press("Backspace");
  await expect(box(page)).toHaveValue("আমি বারিকজাই");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Space");
  await expect(box(page)).toHaveValue("আমি বারি জাই");
  expect(await box(page).evaluate((el) => el.selectionStart)).toBe(9);
  await page.keyboard.press("Control+z");
  await expect(box(page)).toHaveValue("আমি bari জাই");
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(textOf(writes()[0])).toEqual(["আমি bari জাই"]);
});

test("Undo spelling keeps the field focused, and the Roman text is what is saved", async ({ page }) => {
  const { writes } = await open(page);
  await atEnd(page);
  await press(page, " email");
  await bar(page).getByRole("button", { name: "Undo spelling" }).click();
  await expect(box(page)).toHaveValue("আমি email");
  await expect(box(page)).toBeFocused();
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(textOf(writes()[0])).toEqual(["আমি email"]);
});

test("Ctrl+M and the switch give literal English", async ({ page }) => {
  await open(page);
  await atEnd(page);
  await page.keyboard.press("Control+m");
  await expect(onSwitch(page)).not.toBeChecked();
  await press(page, " Google");
  await page.keyboard.press("Control+m");
  await press(page, " jai");
  await expect(box(page)).toHaveValue("আমি Google জাই");
  await onSwitch(page).click();
  await atEnd(page);
  await press(page, " ok");
  await expect(box(page)).toHaveValue("আমি Google জাই ok");
});

test("pasted text is not converted", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await atEnd(page);
  await page.evaluate(() => navigator.clipboard.writeText(" hello ami"));
  await page.keyboard.press("ControlOrMeta+v");
  await expect(box(page)).toHaveValue("আমি hello ami");
});

// A phone keyboard composes the word in place and commits it. Chromium's own input pipeline, not synthetic events.
async function keyboardComposes(page, word, { commit = true } = {}) {
  const ime = await page.context().newCDPSession(page);
  for (let i = 1; i <= word.length; i += 1) {
    await ime.send("Input.imeSetComposition", { text: word.slice(0, i), selectionStart: i, selectionEnd: i });
  }
  if (commit) await ime.send("Input.insertText", { text: word });
}

test("a composing keyboard: Roman while composing, converted once on commit, and saved", async ({ page }) => {
  const { writes } = await open(page);
  await atEnd(page);
  await press(page, " ");
  await keyboardComposes(page, "tumi", { commit: false });
  await expect(box(page)).toHaveValue("আমি tumi");
  const ime = await page.context().newCDPSession(page);
  await ime.send("Input.insertText", { text: "tumi" });
  await expect(box(page)).toHaveValue("আমি তুমি");
  await press(page, " ");
  await keyboardComposes(page, "jai");
  await expect(box(page)).toHaveValue("আমি তুমি জাই");
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(textOf(writes()[0])).toEqual(["আমি তুমি জাই"]);
});

test("a word still being composed when Update is pressed is saved as the box shows it", async ({ page }) => {
  const { writes } = await open(page);
  await atEnd(page);
  await press(page, " ");
  await keyboardComposes(page, "jai", { commit: false });
  // The press takes the focus, which commits the composition first: converted, then saved.
  await button(page, "Update").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(textOf(writes()[0])).toEqual(["আমি জাই"]);
});

test("Shift+D in a Bengali translation is the letter ড, not a formula mark", async ({ page }) => {
  await open(page);
  await atEnd(page);
  await press(page, " ");
  await page.keyboard.press("Shift+D");
  await page.keyboard.press("a");
  await expect(box(page)).toHaveValue("আমি ডা");
});

test("a Kokborok project has no toolbar and nothing is converted", async ({ page }) => {
  const { writes } = await open(page, { project: { tgt_language: "Kokborok" }, rows: [mine("Twi")] });
  await expect(bar(page)).toHaveCount(0);
  await atEnd(page);
  await press(page, " kotor");
  await page.keyboard.press("Control+m");
  await press(page, " ami");
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(textOf(writes()[0])).toEqual(["Twi kotor ami"]);
});

const chain = () => [
  annotationOf(21, { completed_by: 2, result: line("আমি") }),
  annotationOf(22, {
    completed_by: 1,
    annotation_type: 2,
    annotation_status: "draft",
    parent_annotation: 21,
    result: line("আমি"),
  }),
  annotationOf(23, {
    completed_by: 1,
    annotation_type: 3,
    annotation_status: "draft",
    parent_annotation: 22,
    result: line("আমি"),
  }),
];

for (const [name, setup, id] of [
  ["reviewer", { screen: "review", role: 2, stage: 2, rows: chain().slice(0, 2) }, 22],
  ["super checker", { screen: "SuperChecker", role: 3, stage: 3, rows: chain() }, 23],
]) {
  test(`${name}: converts, and Draft sends the converted text`, async ({ page }) => {
    const { writes } = await open(page, setup);
    await page.waitForTimeout(500);
    await atEnd(page);
    await press(page, " jai");
    await expect(box(page)).toHaveValue("আমি জাই");
    await button(page, "Draft").click();
    await expect.poll(() => writes().length).toBeGreaterThan(0);
    expect(writes()[0]).toMatchObject({ path: `/annotation/${id}/` });
    expect(textOf(writes()[0])).toEqual(["আমি জাই"]);
  });
}

// A custom form: the boxes type phonetically too, and the typed letters stay out of the form's option hotkeys.
test("a custom form: the corrected translation types in Bengali and no hotkey changes the choice", async ({ page }) => {
  const rows = [
    annotationOf(21, {
      completed_by: 1,
      annotation_status: "draft",
      result: [
        {
          id: "c1",
          from_name: "q_is_correct",
          to_name: "f_translation",
          type: "choices",
          origin: "manual",
          value: { choices: ["has_errors"] },
        },
      ],
    }),
  ];
  await open(page, {
    type: "CustomAnnotation",
    config: F.TRANSLATION_XML,
    data: F.translationData("Where is the market?", "বাজার কোথায়?"),
    rows,
  });
  const corrected = page.locator("textarea:visible").first();
  await atEnd(page);
  await press(page, " c e w 1 2");
  await expect(corrected).toHaveValue("বাজার কোথায়? চ এ ও ১ ২");
  await expect(page.locator(".ant-radio-wrapper").filter({ hasText: "Has errors" })).toHaveClass(/-checked/);
});

test("nothing typed leaves the app: no request while typing", async ({ page }) => {
  const requests = [];
  page.on("request", (request) => requests.push(request));
  await open(page);
  await atEnd(page);
  const loaded = requests.length;
  await press(page, " ami tumi jai");
  await page.waitForTimeout(500);
  await expect(box(page)).toHaveValue("আমি আমি তুমি জাই");
  expect(requests.slice(loaded).map((request) => request.url())).toEqual([]);
  const sent = requests.map((request) => `${decodeURIComponent(request.url())} ${request.postData() || ""}`).join("\n");
  expect(sent).not.toMatch(/tumi|তুমি/);
});

test("the script's name is not cut off in its box on the labelling screen", async ({ page }) => {
  await open(page);
  const list = bar(page).getByRole("combobox", { name: "Script" });
  expect(await list.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
});
