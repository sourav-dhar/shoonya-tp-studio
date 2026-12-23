// The server's advice on a saved answer (card P8-3): the save goes on as always, and the advice is there on the page
// that loads after it, until it is closed.
const { test, expect } = require("@playwright/test");
const { button, tick, annotationOf } = require("./support/annotationScreen");
const { openCustom, flagPage, expectReloaded } = require("./support/customScreen");

const XML = `<View>
  <Text name="text" value="$text"/>
  <Choices name="issues" toName="text" choice="multiple">
    <Choice value="Wrong script"/>
  </Choices>
</View>`;

const MESSAGE = "Write it: this is the same as “Source”.";
const advice = [{ question: "written", code: "same_as_source", message: MESSAGE }];
const own = () => annotationOf(21, { completed_by: 1, annotation_status: "draft" });
const shown = (page) => page.getByRole("alert").filter({ hasText: "Task 5 is saved. Please check:" });

for (const [name, rows, press, status] of [
  ["a first submit", () => [], "Submit", 201],
  ["an update", () => [own()], "Update", 200],
]) {
  test(`${name} reloads as always, then shows the advice until it is closed`, async ({ page }) => {
    const { refuse, sent } = await openCustom(page, { xml: XML, data: { text: "A line." }, rows: rows() });
    refuse.push({ status, body: { id: 21, advice } });
    await tick(page, "Wrong script");
    await flagPage(page);
    await button(page, press).click();
    await expect.poll(() => sent.length).toBe(1);
    await expectReloaded(page);
    await expect(shown(page)).toContainText(MESSAGE);

    await shown(page).getByRole("button", { name: "Close" }).click();
    await expect(shown(page)).toHaveCount(0);
    await page.reload();
    await button(page, press === "Submit" ? "Submit" : "Update").waitFor();
    await expect(shown(page)).toHaveCount(0);
  });
}
