// Saves on the all-tasks screen: a custom form is not stopped by the box-label check, and a refused update is said,
// with the answers kept.
const { test, expect } = require("@playwright/test");
const { button, tick, annotationOf, choices } = require("./support/annotationScreen");
const {
  openCustom,
  refusal,
  mark,
  highlighted,
  flagPage,
  expectNotReloaded,
  expectReloaded,
  at,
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

const TEXT = "first line\nsecond word here";
const REFUSED = "Why drop it?: choose at least 1";

const openAll = (page, extra = {}) =>
  openCustom(page, { xml: TICKS, data: { text: TEXT }, screen: "Alltask", role: 5, rows: [], ...extra });

// No button of this screen updates a saved row; Label Studio's own action is what its button would call.
const update = (page) => page.evaluate(() => window.Htx.updateAnnotation());

const saved = (result, extra = {}) =>
  annotationOf(21, { completed_by: 2, annotation_status: "labeled", result, ...extra });
const span = () => ({
  id: "s1",
  from_name: "q_entities",
  to_name: "text",
  type: "labels",
  origin: "manual",
  value: { ...at(TEXT, "word"), labels: ["person"] },
});

test("a new custom annotation is submitted, as labeled", async ({ page }) => {
  const { sent } = await openAll(page);
  await tick(page, "Wrong script");
  await button(page, "Submit").click();
  await expect.poll(() => sent.map((w) => [w.method, w.annotation_status])).toEqual([["POST", "labeled"]]);
  expect(sent[0].result[0].value.choices).toEqual(["Wrong script"]);
});

test("a refused first save of a custom form keeps the answers, and the next press sends them again", async ({ page }) => {
  const { refuse, sent } = await openAll(page);
  refuse.push(refusal(REFUSED));
  await tick(page, "Wrong script");
  await flagPage(page);
  await button(page, "Submit").click();
  await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible();
  await expectNotReloaded(page);
  await button(page, "Update").click();
  await expect.poll(() => sent.map((w) => w.method)).toEqual(["POST", "POST"]);
  await expectReloaded(page);
});

test("a custom update is sent, and leaves the row's status as it was", async ({ page }) => {
  const { sent } = await openAll(page, { rows: [saved([choices("issues", "i1", ["Other"])])] });
  await tick(page, "Wrong script");
  await flagPage(page);
  await update(page);
  await expect.poll(() => sent.map((w) => [w.method, w.annotation_status])).toEqual([["PATCH", "labeled"]]);
  await expectReloaded(page);
});

test("a refused custom update shows the server's message and keeps the marks", async ({ page }) => {
  const { refuse, sent } = await openAll(page, { xml: SPANS, rows: [saved([span()])] });
  refuse.push(refusal(REFUSED));
  await mark(page, "Person", "line");
  await page.evaluate(() => localStorage.setItem("labelAll", "true"));
  const asked = [];
  page.on("request", (request) => request.url().includes("/projects/1/next") && asked.push(request.url()));
  await flagPage(page);
  await update(page);
  await expect(page.getByRole("alert").filter({ hasText: REFUSED })).toBeVisible();
  await expectNotReloaded(page);
  expect(await highlighted(page)).toEqual(["line", "word"]);
  expect(sent).toHaveLength(1);
  expect(asked).toEqual([]);
});

test("a refused update of a fixed-type row is said, and the page stays", async ({ page }) => {
  const { refuse, sent } = await openAll(page, { type: "TextAuditing", xml: SPANS, rows: [saved([span()])] });
  refuse.push({ status: 500, body: {} });
  await flagPage(page);
  await update(page);
  await expect(page.getByRole("alert").filter({ hasText: "Error in saving annotation" })).toBeVisible();
  await expectNotReloaded(page);
  expect(sent).toHaveLength(1);
});
