// The review and super check screens with a custom form (card P3-2b): a result the server refuses is shown in the
// server's words, the answers stay, the next task is not opened, and auto-save goes on. Marks are sent as made.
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

const TICKS = `<View>
  <Text name="text" value="$text"/>
  <Choices name="issues" toName="text" choice="multiple">
    <Choice value="Wrong script"/>
    <Choice value="Other"/>
  </Choices>
</View>`;

const SPANS = `<View>
  <Text name="text" value="$text"/>
  <Labels name="q_entities" toName="text">
    <Label value="Person" alias="person"/>
  </Labels>
</View>`;

const TEXT = "\u{1F600} first line\nsecond word here";
const REFUSED = "Why drop it?: choose at least 1";

const saved = () => [choices("issues", "i1", ["Other"])];
const row = (id, completed_by, annotation_type, annotation_status, parent_annotation, result) =>
  annotationOf(id, { completed_by, annotation_type, annotation_status, parent_annotation, result });

const SCREENS = {
  reviewer: {
    screen: "review",
    role: 2,
    stage: 2,
    status: "accepted",
    accept: async (page) => {
      await button(page, "Accept").click();
      await page.getByRole("menuitem", { name: "with No Changes" }).click();
    },
    sendBack: (page) => button(page, "Revise").click(),
    rows: (result = saved()) => [
      row(21, 2, 1, "labeled", null, result),
      row(22, 1, 2, "draft", 21, result),
    ],
  },
  "super checker": {
    screen: "SuperChecker",
    role: 3,
    stage: 3,
    status: "validated",
    // without a count of checks so far, Reject is disabled
    task: { revision_loop_count: { super_check_count: 0 } },
    accept: async (page) => {
      await button(page, "Validate").click();
      await page.getByRole("menuitem", { name: "Validated No Changes" }).click();
    },
    sendBack: (page) => button(page, "Reject").click(),
    rows: (result = saved()) => [
      row(21, 2, 1, "labeled", null, result),
      row(22, 3, 2, "accepted", 21, result),
      row(23, 1, 3, "draft", 22, result),
    ],
  },
};

const NOTICE = "Some saved answers cannot be shown";
const autoSaveNotice = (page) => page.getByText(/Auto-save (is )?enabled for this scenario/);
const lost = () => [textarea("a_box_the_form_lost", "x1", ["kept"])];
// The rows again as task 6's (ids 31 and up), the user's own one holding an answer the form cannot show.
const nextTaskRows = (rows) =>
  rows().map((r, i, all) => ({
    ...r,
    id: r.id + 10,
    task: 6,
    parent_annotation: r.parent_annotation && r.parent_annotation + 10,
    result: i === all.length - 1 ? lost() : r.result,
  }));

const issue = (page) => page.locator(".ant-checkbox-wrapper").filter({ hasText: "Wrong script" });
const nextRequests = (page) => {
  const asked = [];
  page.on("request", (request) => request.url().includes("/next/") && asked.push(request.url()));
  return asked;
};

for (const [name, { screen, role, stage, status, task, accept, sendBack, rows }] of Object.entries(SCREENS)) {
  const open = (page, extra = {}) =>
    openCustom(page, { xml: TICKS, data: { text: "A line." }, screen, role, stage, task, rows: rows(), ...extra });

  async function expectKept(page, message = REFUSED) {
    await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
    await expectNotReloaded(page);
    await expect(issue(page)).toHaveClass(/ant-checkbox-wrapper-checked/);
    expect(page.url()).toContain(`/projects/1/${screen}/5`);
  }

  for (const [action, act] of [["accept", accept], ["send back", sendBack]]) {
    test(`${name}: a refused ${action} is shown, keeps the answers, does not move on, and auto-save goes on`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("labelAll", "true"));
      const asked = nextRequests(page);
      const { refuse, sent } = await open(page);
      refuse.push(refusal(REFUSED));
      await tick(page, "Wrong script");
      await flagPage(page);
      await act(page);
      await expectKept(page);
      expect(asked).toEqual([]);
      await hideTab(page);
      await expect.poll(() => sent.length).toBe(2);
      expect(sent[1]).toMatchObject({ auto_save: true, annotation_status: "draft" });
    });
  }

  test(`${name}: a refusal that arrives on the next task does not turn its auto-save on`, async ({ page }) => {
    const { sent } = await open(page, { fixtures: unshowableNext(nextTaskRows(rows)) });
    const late = await lateRefusal(page, rows().at(-1).id, REFUSED);
    await tick(page, "Wrong script");
    await accept(page);
    await expect.poll(() => late.held.length).toBe(1);
    await page.evaluate((s) => (location.hash = `#/projects/1/${s}/6`), screen);
    await expect(page.getByText(NOTICE)).toBeVisible();
    late.release();
    await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible();
    await expect(autoSaveNotice(page)).toHaveCount(0);
    await hideTab(page);
    await page.waitForTimeout(1500);
    expect(sent).toEqual([]);
  });

  test(`${name}: auto-save that was off stays off after a refused accept`, async ({ page }) => {
    const all = rows();
    all.at(-1).result = [...saved(), ...lost()];
    const { refuse, sent } = await open(page, { rows: all });
    refuse.push(refusal(REFUSED));
    await expect(page.getByText(NOTICE)).toBeVisible();
    await accept(page);
    await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible();
    await hideTab(page);
    await page.waitForTimeout(1500);
    expect(sent).toHaveLength(1);
  });

  test(`${name}: after a refused accept, accepting again goes through`, async ({ page }) => {
    const { refuse, sent } = await open(page);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await accept(page);
    await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible();
    // Label Studio ignores a second submit for half a second after the first.
    await page.waitForTimeout(700);
    await accept(page);
    await expect.poll(() => sent.map((w) => w.annotation_status)).toEqual([status, status]);
    expect(sent[1].result[0].value.choices).toEqual(["Wrong script", "Other"]);
  });

  test(`${name}: a refused Skip shows the server's message and does not move on`, async ({ page }) => {
    const asked = nextRequests(page);
    const { refuse } = await open(page);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, "Skip").click();
    await expectKept(page);
    expect(asked).toEqual([]);
  });

  test(`${name}: a refused auto-save shows the server's message`, async ({ page }) => {
    const { refuse } = await open(page);
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await hideTab(page);
    await expectKept(page);
  });

  test(`${name}: a fixed-type project says what it said before`, async ({ page }) => {
    const { refuse } = await open(page, { type: "TextAuditing" });
    refuse.push(refusal(REFUSED));
    await tick(page, "Wrong script");
    await flagPage(page);
    await accept(page);
    await expectKept(page, "Error in saving annotation");
    await expect(page.getByText(REFUSED)).toHaveCount(0);
  });

  test(`${name}: a marked word is accepted as it was selected, after an emoji on an earlier line`, async ({ page }) => {
    const { sent } = await openCustom(page, { xml: SPANS, data: { text: TEXT }, screen, role, stage, task, rows: rows([]) });
    await mark(page, "Person", "word");
    await accept(page);
    await expect.poll(() => sent.length).toBe(1);
    const { start, end, text } = sent[0].result[0].value;
    expect({ start, end, text }).toEqual(at(TEXT, "word"));
  });
}

// The all-tasks screen has no save button for a saved row, but Label Studio gives a new annotation (a task without
// rows, or after Delete) a Submit, and it reaches the server.
test.describe("all tasks", () => {
  const openAll = (page, extra = {}) =>
    openCustom(page, { xml: SPANS, data: { text: TEXT }, screen: "Alltask", role: 5, rows: [], ...extra });

  test("a refused first save shows the message and keeps the marks, and the next press sends them again", async ({ page }) => {
    const { refuse, sent } = await openAll(page);
    refuse.push(refusal(REFUSED));
    await mark(page, "Person", "word");
    await flagPage(page);
    await button(page, "Submit").click();
    await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible();
    await expectNotReloaded(page);
    expect(await highlighted(page)).toEqual(["word"]);

    await page.waitForTimeout(700);
    await button(page, "Update").click();
    await expect.poll(() => sent.map((w) => w.method)).toEqual(["POST", "POST"]);
    await expectReloaded(page);
  });

  test("a fixed-type project still reloads after submit as today, even when refused", async ({ page }) => {
    const { refuse, sent } = await openAll(page, { type: "TextAuditing" });
    refuse.push(refusal(REFUSED));
    await mark(page, "Person", "word");
    await flagPage(page);
    await button(page, "Submit").click();
    await expect.poll(() => sent.length).toBe(1);
    await expectReloaded(page);
  });
});
