// The custom annotation screen for people who use a screen reader or see low contrast poorly (K-p7-1-3): the number and
// text boxes are named by their question's title, and nothing serious is left for axe to find.
const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { button, annotationOf, choices, textarea } = require("./support/annotationScreen");
const { openCustom } = require("./support/customScreen");

// The shape the backend generates: a heading for the title (and one for the description) beside the control, and a
// question that shows only for one answer.
const FORM = `<View>
  <View><Header value="Text" size="4"/><Text name="f_text" value="$text"/></View>
  <View><Header value="Keep or drop?" size="4"/><Choices name="q_keep" toName="f_text" choice="single-radio" showInline="true">
    <Choice value="Keep" alias="keep"/><Choice value="Drop" alias="drop"/>
  </Choices></View>
  <View><Header value="Year mentioned" size="4"/><Number name="q_year" toName="f_text"/></View>
  <View><Header value="Meaning in English" size="4"/><Header value="One or two sentences." size="5"/>
    <TextArea name="q_meaning" toName="f_text" rows="3" maxSubmissions="1" editable="true" transcription="true"/></View>
  <View><Header value="One word for it" size="4"/>
    <TextArea name="q_word" toName="f_text" rows="1" maxSubmissions="1" editable="true" transcription="true"/></View>
</View>`;

const ANSWERED = [
  choices("q_keep", "k1", ["keep"]),
  { id: "n1", from_name: "q_year", to_name: "f_text", type: "number", origin: "manual", value: { number: 1947 } },
  textarea("q_meaning", "t1", ["A greeting."], "f_text"),
  textarea("q_word", "t2", ["greeting"], "f_text"),
];

const open = (page, result) =>
  openCustom(page, {
    xml: FORM,
    data: { text: "A line." },
    rows: [annotationOf(21, { completed_by: 1, annotation_status: "draft", result })],
  });

const serious = async (page) => {
  // the entrance animations settle, so that colours are final when axe reads them
  await page.waitForTimeout(1000);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return axe.violations
    .filter((v) => ["serious", "critical"].includes(v.impact))
    .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} ${n.any.map((c) => c.message).join(" ")}`));
};

for (const [name, result] of [
  ["empty", []],
  ["answered", ANSWERED],
]) {
  test(`${name}: every box is named by its question`, async ({ page }) => {
    await open(page, result);
    const screen = page.locator(".lsf-main-view");
    await expect(screen.getByRole("spinbutton", { name: "Year mentioned", exact: true })).toBeVisible();
    await expect(screen.getByRole("textbox", { name: "Meaning in English", exact: true })).toBeVisible();
    await expect(screen.getByRole("textbox", { name: "One word for it", exact: true })).toBeVisible();
  });

  test(`${name}: axe finds nothing serious`, async ({ page }) => {
    await open(page, result);
    await expect(button(page, "Update")).toBeVisible();
    expect(await serious(page)).toEqual([]);
  });
}
