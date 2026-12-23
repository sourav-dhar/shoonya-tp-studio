// "Suggested: Drop, 0.93, from <column>" beside the questions of a custom form (card P8-2): on the annotator's, the
// reviewer's and the super checker's screens, never filled in, hidden with its question, and never in the way of
// labelling when it cannot be loaded. The form is as the backend's generator writes it.
const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { button, annotationOf, choices } = require("./support/annotationScreen");
const { openCustom } = require("./support/customScreen");

const FORM = `<View>
  <Style>.ant-input { font-size: large; }</Style>
  <View>
    <Header value="Document" size="4"/>
    <Text name="f_text" value="$f_text"/>
    <Header value="Predicted label - $f_guess" size="6"/>
    <Header value="Source address - $f_url" size="6"/>
    <Header value="Predicted reasons - $f_why" size="6"/>
  </View>
  <View>
    <Header value="Keep this document?" size="4"/>
    <Choices name="q_decision" toName="f_text" choice="single-radio" showInline="true" required="true" requiredMessage="Please answer: Keep this document?">
      <Choice value="Keep" alias="keep" hotkey="k"/>
      <Choice value="Drop" alias="drop" hotkey="d"/>
    </Choices>
  </View>
  <View visibleWhen="choice-selected" whenTagName="q_decision" whenChoiceValue="drop">
    <Header value="Why drop it?" size="4"/>
    <Choices name="q_reasons" toName="f_text" choice="multiple">
      <Choice value="Spam, or advertising" alias="spam"/>
      <Choice value="Garbled" alias="garbled"/>
    </Choices>
  </View>
  <View>
    <Header value="Quality" size="4"/>
    <Rating name="q_stars" toName="f_text" maxRating="5" icon="star" size="medium"/>
  </View>
</View>`;

const DATA = { f_text: "A line of text.", f_guess: "drop", f_why: "spam", f_url: "https://example.invalid/a" };
const SUGGESTIONS = {
  schema_version: 1,
  ignored: 0,
  suggestions: {
    decision: { value: "drop", labels: ["Drop"], score: 0.93, field: "guess", column: "predicted_label" },
    reasons: { value: ["spam"], labels: ["Spam, or advertising"], score: null, field: "why", column: "predicted_reasons" },
    stars: { value: 4, labels: ["4"], score: 0.5, field: "level", column: "predicted_quality" },
  },
};
const DECISION = "Suggested: Drop, 0.93, from predicted_label";
const REASONS = "Suggested: Spam, or advertising, from predicted_reasons";
const STARS = "Suggested: 4, 0.50, from predicted_quality";
const FAILED = "Suggestions could not be loaded. You can label as usual.";

const row = (id, completed_by, annotation_type, annotation_status, parent_annotation, result = []) =>
  annotationOf(id, { completed_by, annotation_type, annotation_status, parent_annotation, result });
const SCREENS = {
  annotator: { screen: "task", role: 1, stage: 1, rows: () => [row(21, 1, 1, "draft", null)] },
  reviewer: {
    screen: "review",
    role: 2,
    stage: 2,
    rows: () => [row(21, 2, 1, "labeled", null), row(22, 1, 2, "draft", 21)],
  },
  "super checker": {
    screen: "SuperChecker",
    role: 3,
    stage: 3,
    task: { revision_loop_count: { super_check_count: 0 } },
    rows: () => [row(21, 2, 1, "labeled", null), row(22, 3, 2, "accepted", 21), row(23, 1, 3, "draft", 22)],
  },
};

const ROUTE = "http://api.test/task/5/suggestions/";

/** Opens a screen; `answer(route)` answers GET /task/5/suggestions/. */
async function open(page, name = "annotator", { answer, rows } = {}) {
  const asked = [];
  const routes = () =>
    page.route(ROUTE, (route) => {
      asked.push(route.request().headers().authorization);
      if (answer) return answer(route);
      return fulfil(route, 200, SUGGESTIONS);
    });
  const { screen, role, stage, task, rows: standard } = SCREENS[name];
  const custom = await openCustom(page, {
    xml: FORM,
    data: DATA,
    screen,
    role,
    stage,
    task,
    rows: rows ?? standard(),
    routes,
  });
  return { ...custom, asked };
}
const fulfil = (route, status, body) =>
  route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
    body: JSON.stringify(body),
  });

const form = (page) => page.locator(".lsf-main-view");
const checked = (page) => page.locator(".ant-radio-wrapper-checked, .ant-checkbox-wrapper-checked");
const answer = (page, label) => page.locator(".ant-radio-wrapper, .ant-checkbox-wrapper").filter({ hasText: label });
const detail = (page) => page.getByText("Predicted label - drop");
// where the suggestion stands: after its question's title and before its answers
const between = async (page, before, said, after) => {
  const [a, b, c] = await Promise.all(
    [form(page).getByText(before, { exact: true }), form(page).getByText(said), after].map((l) => l.boundingBox())
  );
  expect(a.y).toBeLessThan(b.y);
  expect(b.y + b.height).toBeLessThanOrEqual(c.y + 1);
};
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const name of Object.keys(SCREENS)) {
  test(`${name}: each suggestion is beside its question, and nothing is chosen`, async ({ page }) => {
    const { asked } = await open(page, name);
    await expect(form(page).getByText(DECISION)).toBeVisible();
    await expect(form(page).getByText(STARS)).toBeVisible();
    await between(page, "Keep this document?", DECISION, answer(page, "Keep"));
    await between(page, "Quality", STARS, page.locator(".ant-rate").first());
    await expect(checked(page)).toHaveCount(0);
    await expect(page.locator(".ant-rate-star-full")).toHaveCount(0);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked[0]).toBe("JWT a");
  });

  test(`${name}: a hidden question shows no suggestion until the answer brings it`, async ({ page }) => {
    await open(page, name);
    await expect(form(page).getByText(DECISION)).toBeVisible();
    await expect(page.getByText(REASONS)).toBeHidden();
    await answer(page, "Drop").click();
    await expect(form(page).getByText(REASONS)).toBeVisible();
    await between(page, "Why drop it?", REASONS, answer(page, "Garbled"));
    // the suggested reason is not ticked
    await expect(answer(page, "Spam, or advertising")).not.toHaveClass(/checked/);
    await answer(page, "Keep").click();
    await expect(page.getByText(REASONS)).toBeHidden();
    await expect(form(page).getByText(DECISION)).toBeVisible();
  });

  for (const [how, fails] of [
    ["the server answers 500", (route) => fulfil(route, 500, { message: "x" })],
    ["there is no network", (route) => route.abort()],
    ["the answer never comes", () => new Promise(() => {})],
  ]) {
    test(`${name}: labelling goes on when ${how}`, async ({ page }) => {
      const dialogs = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.message());
        dialog.dismiss();
      });
      const { sent } = await open(page, name, { answer: fails });
      if (how !== "the answer never comes") await expect(page.getByText(FAILED)).toBeVisible();
      await expect(page.getByText(/^Suggested:/)).toHaveCount(0);
      // the raw value stays on screen as the owner set it
      await expect(detail(page)).toBeVisible();
      await answer(page, "Keep").click();
      await expect(answer(page, "Keep")).toHaveClass(/checked/);
      await button(page, "Draft").click();
      await expect.poll(() => sent.length).toBeGreaterThan(0);
      expect(sent[0].result.map((r) => [r.from_name, r.value.choices])).toEqual([["q_decision", ["keep"]]]);
      expect(dialogs).toEqual([]);
    });
  }
}

test("what is saved holds the person's answers only", async ({ page }) => {
  const { sent } = await open(page);
  await expect(form(page).getByText(DECISION)).toBeVisible();
  // one answer of the person's: the three suggestions are on screen, and none of them goes with it
  await answer(page, "Drop").click();
  await expect(form(page).getByText(REASONS)).toBeVisible();
  await button(page, "Draft").click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].result.map((r) => [r.from_name, r.value.choices])).toEqual([["q_decision", ["drop"]]]);
});

test("a saved answer that differs from the suggestion stays as it is", async ({ page }) => {
  await open(page, "annotator", {
    rows: [row(21, 1, 1, "draft", null, [{ ...choices("q_decision", "c1", ["keep"]), to_name: "f_text" }])],
  });
  await expect(form(page).getByText(DECISION)).toBeVisible();
  await expect(answer(page, "Keep")).toHaveClass(/checked/);
  await expect(answer(page, "Drop")).not.toHaveClass(/checked/);
});

test("the detail line of a suggested value is not said a second time; other detail lines stay", async ({ page }) => {
  await open(page);
  await expect(form(page).getByText(DECISION)).toBeVisible();
  await expect(detail(page)).toBeHidden();
  await expect(page.getByText("Source address - https://example.invalid/a")).toBeVisible();
});

test("the detail line of a conditional question's column goes only while the question is shown", async ({ page }) => {
  await open(page);
  await expect(form(page).getByText(DECISION)).toBeVisible();
  const line = page.getByText("Predicted reasons - spam");
  await expect(line).toBeVisible();
  await answer(page, "Drop").click();
  await expect(form(page).getByText(REASONS)).toBeVisible();
  await expect(line).toBeHidden();
  await answer(page, "Keep").click();
  await expect(line).toBeVisible();
});

test("detail lines stay when the server left a value out", async ({ page }) => {
  await open(page, "annotator", { answer: (route) => fulfil(route, 200, { ...SUGGESTIONS, ignored: 1 }) });
  await expect(form(page).getByText(DECISION)).toBeVisible();
  await expect(detail(page)).toBeVisible();
});

test("a project without custom questions on the server shows nothing and no warning (404)", async ({ page }) => {
  await open(page, "annotator", { answer: (route) => fulfil(route, 404, { message: "no custom questions" }) });
  await expect(answer(page, "Keep")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByText(/^Suggest/)).toHaveCount(0);
  await expect(detail(page)).toBeVisible();
});

test("a fixed project type asks for no suggestions", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => request.url().includes("/suggestions") && asked.push(request.url()));
  const { openScreen, TICKS } = require("./support/annotationScreen");
  await openScreen(page, {
    type: "TextAuditing",
    config: TICKS,
    rows: [row(21, 1, 1, "draft", null)],
  });
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
});

// from the top of the page, where the app's fixed header covers nothing
async function shot(page, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
}

for (const size of [
  { width: 1280, height: 800 },
  { width: 360, height: 740 },
]) {
  for (const name of Object.keys(SCREENS)) {
    test(`${name} at ${size.width}px: readable, inside the page, and axe finds nothing serious`, async ({ page }, info) => {
      await page.setViewportSize(size);
      await open(page, name);
      await expect(form(page).getByText(DECISION)).toBeVisible();
      if (process.env.SHOTS) await shot(page, `${name.replace(" ", "-")}-${size.width}-untouched`);
      await answer(page, "Drop").click();
      const notes = [DECISION, REASONS, STARS].map((said) => form(page).getByText(said));
      for (const note of notes) await expect(note).toBeVisible();
      for (const note of notes) {
        const box = await note.boundingBox();
        const view = await form(page).boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(view.x - 1);
        expect(box.x + box.width).toBeLessThanOrEqual(view.x + view.width + 1);
        expect(await note.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        // nothing lies over it
        await note.scrollIntoViewIfNeeded();
        expect(
          await note.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          })
        ).toBe(true);
      }
      await page.waitForTimeout(1000);
      const axe = await new AxeBuilder({ page }).include(".lsf-main-view").withTags(["wcag2a", "wcag2aa"]).analyze();
      const said = axe.violations
        .filter((v) => ["serious", "critical"].includes(v.impact))
        .flatMap((v) => v.nodes.filter((n) => /shoonya-/.test(n.html + n.target.join(" "))).map((n) => `${v.id}: ${n.target}`));
      expect(said).toEqual([]);
      if (process.env.SHOTS) await shot(page, `${name.replace(" ", "-")}-${size.width}`);
    });
  }
}

test("the page does not scroll further sideways with suggestions than without", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, "annotator", { answer: (route) => fulfil(route, 404, {}) });
  const without = await sideways(page);
  await page.unroute(ROUTE);
  await page.route(ROUTE, (route) => fulfil(route, 200, SUGGESTIONS));
  await page.reload();
  await expect(form(page).getByText(DECISION)).toBeVisible({ timeout: 20000 });
  expect(await sideways(page)).toBeLessThanOrEqual(without);
});
