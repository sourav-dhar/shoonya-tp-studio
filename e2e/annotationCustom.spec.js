// The annotator screen with a custom form (card P3-2a): marked words are sent where they are and as they are, and a
// save the server refuses leaves the form and the answers on screen.
const { test, expect } = require("@playwright/test");
const { button, hideTab, tick, annotationOf, choices, textarea } = require("./support/annotationScreen");
const {
  openCustom,
  refusal,
  mark,
  highlighted,
  flagPage,
  expectNotReloaded,
  expectReloaded,
  at,
  unshowableNext,
  lateRefusal,
} = require("./support/customScreen");

// Emoji and Chakma letters are two UTF-16 code units and one code point each.
const CHAKMA = "\u{11103}\u{11107}\u{11134}\u{1111F}";
const TEXT = `\u{1F600}\u{1F600}\u{1F600} first line\nsecond word here\n${CHAKMA} ${CHAKMA}\u{11127} last part`;

const SPANS = `<View>
  <Text name="text" value="$text"/>
  <Labels name="q_entities" toName="text">
    <Label value="Person" alias="person"/>
    <Label value="Place" alias="place"/>
  </Labels>
  <Choices name="issues" toName="text" choice="multiple">
    <Choice value="Wrong script"/>
    <Choice value="Other"/>
  </Choices>
</View>`;

const TICKS = `<View>
  <Text name="text" value="$text"/>
  <Choices name="issues" toName="text" choice="multiple">
    <Choice value="Wrong script"/>
    <Choice value="Other"/>
  </Choices>
  <TextArea name="q_note" toName="text" rows="2" editable="true" maxSubmissions="1"/>
</View>`;

const REFUSED = "Why drop it?: choose at least 1";

const own = (extra = {}) => annotationOf(21, { completed_by: 1, annotation_status: "draft", ...extra });

const marks = (write) =>
  write.result
    .filter((r) => r.type === "labels")
    .map(({ value: { start, end, text } }) => ({ start, end, text }))
    .sort((a, b) => a.start - b.start);

const issue = (page) => page.locator(".ant-checkbox-wrapper").filter({ hasText: "Wrong script" });

const spans = (page, rows = [own()]) => openCustom(page, { xml: SPANS, data: { text: TEXT }, rows });
const ticks = (page, rows, extra) => openCustom(page, { xml: TICKS, data: { text: "A line." }, rows, ...extra });

test.describe("marked words", () => {
  // Selected out of text order on purpose: each earlier mark splits the text the next offset is counted over.
  const words = [["Person", "word"], ["Place", "here"], ["Place", "last"], ["Person", "second"], ["Person", "line"]];
  const expected = ["line", "second", "word", "here", "last"].map((word) => at(TEXT, word));

  test("after emoji and Chakma letters they are sent in code points, before and after a reload", async ({ page }) => {
    const { sent } = await spans(page);
    for (const [label, word] of words) await mark(page, label, word);

    await flagPage(page);
    await button(page, "Update").click();
    await expect.poll(() => sent.length).toBe(1);
    expect(marks(sent[0])).toEqual(expected);

    // The saved row is what the reloaded screen shows, and what it sends again.
    await expectReloaded(page);
    await page.locator(".lsf-richtext__container .htx-highlight").first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500);
    expect(await highlighted(page)).toEqual(["line", "second", "word", "here", "last"]);
    await button(page, "Update").click();
    await expect.poll(() => sent.length).toBe(2);
    expect(marks(sent[1])).toEqual(expected);
  });

  test("a mark on Chakma letters, and one after them on the same line", async ({ page }) => {
    const { sent } = await spans(page);
    await mark(page, "Person", `${CHAKMA}\u{11127}`);
    await mark(page, "Place", "part");
    await button(page, "Update").click();
    await expect.poll(() => sent.length).toBe(1);
    expect(marks(sent[0])).toEqual([at(TEXT, `${CHAKMA}\u{11127}`), at(TEXT, "part")]);
  });

  test("the first save of a task sends code points too", async ({ page }) => {
    const { sent } = await spans(page, []);
    await mark(page, "Person", "word");
    await mark(page, "Place", "last");
    await button(page, "Submit").click();
    await expect.poll(() => sent.length).toBe(1);
    expect(marks(sent[0])).toEqual([at(TEXT, "word"), at(TEXT, "last")]);
  });

  for (const [name, save] of [
    ["Draft", (page) => button(page, "Draft").click()],
    ["auto-save", hideTab],
  ]) {
    test(`${name} sends the marked text as it was selected`, async ({ page }) => {
      const { sent } = await spans(page);
      await mark(page, "Person", "word");
      await save(page);
      await expect.poll(() => sent.length).toBe(1);
      expect(marks(sent[0])).toEqual([at(TEXT, "word")]);
    });
  }
});

test.describe("a save of the person's own row", () => {
  const saved = () => [own({ result: [choices("issues", "i1", ["Other"]), textarea("q_note", "t1", ["old"])] })];

  test("goes to that row when the first answer is cleared", async ({ page }) => {
    const { sent } = await ticks(page, saved());
    await tick(page, "Other");
    await button(page, "Update").click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].result.map((r) => r.from_name)).toEqual(["q_note"]);
  });

  test("auto-save of an empty form does not crash", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const { sent } = await ticks(page, [own()]);
    await hideTab(page);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].result).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("a capital D typed in an added line stays D", async ({ page }) => {
    await ticks(page, saved());
    const line = page.locator(".ant-typography").filter({ hasText: "old" }).first();
    await line.locator(".ant-typography-edit").click();
    const editor = page.locator('.ant-typography-edit-content textarea');
    await editor.fill("");
    for (const key of ["Shift+D", "a", "Shift+F", "Shift+V"]) await editor.press(key);
    await expect(editor).toHaveValue("DaFV");
  });
});

test.describe("a refused save", () => {
  async function expectKept(page, message = REFUSED) {
    await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
    await expectNotReloaded(page);
    await expect(issue(page)).toHaveClass(/ant-checkbox-wrapper-checked/);
    expect(page.url()).toContain("/projects/1/task/5");
  }

  test("first submit: the message is shown, the answers stay, and the next press sends them again", async ({ page }) => {
    const { refuse, sent } = await ticks(page, []);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, "Submit").click();
    await expectKept(page);

    // Label Studio now calls the button Update, though there is still no row: it must create one.
    await button(page, "Update").click();
    await expect.poll(() => sent.map((w) => w.method)).toEqual(["POST", "POST"]);
    expect(sent[1].result[0].value.choices).toEqual(["Wrong script"]);
    await expectReloaded(page);
  });

  test("a refused Draft does not turn the next submit into a draft", async ({ page }) => {
    const { refuse, sent } = await ticks(page, []);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, "Draft").click();
    await expectKept(page);
    await button(page, "Update").click();
    await expect.poll(() => sent.map((w) => w.annotation_status)).toEqual(["draft", "labeled"]);
  });

  test("update: the message is shown, the page stays and auto-save goes on", async ({ page }) => {
    const { refuse, sent } = await ticks(page, [own()]);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, "Update").click();
    await expectKept(page);
    await hideTab(page);
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1].auto_save).toBe(true);
  });

  test("a refused Draft of a saved row does not turn the next Update into a draft", async ({ page }) => {
    const { refuse, sent } = await ticks(page, [own({ annotation_status: "unlabeled" })]);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, "Draft").click();
    await expectKept(page);
    await button(page, "Update").click();
    await expect.poll(() => sent.map((w) => w.annotation_status)).toEqual(["draft", "labeled"]);
  });

  test("auto-save shows the server's message", async ({ page }) => {
    const { refuse } = await ticks(page, [own()]);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await hideTab(page);
    await expectKept(page);
  });

  test("while labelling all tasks, a refused update does not open the next task", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("labelAll", "true"));
    const next = [];
    page.on("request", (request) => request.url().includes("/next/") && next.push(request.url()));
    const { refuse } = await ticks(page, [own()]);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, "Update").click();
    await expectKept(page);
    expect(next).toEqual([]);
  });

  test("a refusal that arrives on the next task does not turn its auto-save on", async ({ page }) => {
    const next = [annotationOf(31, { task: 6, completed_by: 1, annotation_status: "draft", result: [textarea("a_box_the_form_lost", "x1", ["kept"])] })];
    const { sent } = await ticks(page, [own()], { fixtures: unshowableNext(next) });
    const late = await lateRefusal(page, 21, REFUSED);
    await tick(page, "Wrong script");
    await button(page, "Update").click();
    await expect.poll(() => late.held.length).toBe(1);
    await page.evaluate(() => (location.hash = "#/projects/1/task/6"));
    await expect(page.getByText("Some saved answers cannot be shown")).toBeVisible();
    late.release();
    await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible();
    await expect(page.getByText(/Auto-save (is )?enabled for this scenario/)).toHaveCount(0);
    await hideTab(page);
    await page.waitForTimeout(1500);
    expect(sent).toEqual([]);
  });

  test("skip: the next task is not opened", async ({ page }) => {
    const next = [];
    page.on("request", (request) => request.url().includes("/next/") && next.push(request.url()));
    const { refuse } = await ticks(page, [own()]);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, "Skip").click();
    await expectKept(page);
    expect(next).toEqual([]);
  });

  test("a server error on the first submit keeps the answers too", async ({ page }) => {
    const { refuse } = await ticks(page, []);
    refuse.push({ status: 500, body: {} });
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, "Submit").click();
    await expectKept(page, "Error in saving annotation");
  });
});

test("a fixed-type project still reloads after submit as today, even when refused", async ({ page }) => {
  const { refuse, sent } = await openCustom(page, {
    xml: TICKS,
    data: { text: "A line." },
    rows: [],
    type: "TextAuditing",
  });
  refuse.push(refusal(REFUSED));
  await tick(page, "Wrong script");
  await flagPage(page);
  await button(page, "Submit").click();
  await expect.poll(() => sent.length).toBe(1);
  await expectReloaded(page);
});
