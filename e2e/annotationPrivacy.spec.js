// A task screen sends nothing of the task to AI4Bharat's glossary service. The screen mounts the glossary panel,
// hidden, as soon as the task is loaded, so this has to hold before anyone presses "Glossary".
const { test, expect } = require("@playwright/test");
const { openScreen, annotationOf, textarea, TRANSLATION } = require("./support/annotationScreen");

const GLOSSARY = "https://glossary-api.ai4bharat.org";

for (const screen of ["task", "review", "SuperChecker"]) {
  test(`the ${screen} screen of a translation task asks the glossary service for nothing`, async ({ page }) => {
    const sent = [];
    // aborted here: the live service must not get a test's request (K-122)
    await page.context().route(`${GLOSSARY}/**`, (route) => {
      sent.push(`${route.request().method()} ${route.request().url()} ${route.request().postData() || ""}`);
      return route.abort();
    });
    const answer = [textarea("output_text", "t1", ["Twima."], "input_text")];
    await openScreen(page, {
      screen,
      type: "MonolingualTranslation",
      config: TRANSLATION,
      role: screen === "task" ? 1 : 3,
      stage: screen === "task" ? 1 : screen === "review" ? 2 : 3,
      data: { input_language: "English" },
      rows: [
        annotationOf(21, { completed_by: 1, result: answer }),
        annotationOf(22, { completed_by: 1, annotation_type: 2, parent_annotation: 21, result: answer }),
        annotationOf(23, { completed_by: 1, annotation_type: 3, parent_annotation: 22, result: answer }),
      ].slice(0, screen === "task" ? 1 : screen === "review" ? 2 : 3),
    });
    expect(sent, "sent by opening the task").toEqual([]);
    await page.getByRole("button", { name: "Glossary", exact: true }).click();
    await page.waitForTimeout(1000);
    expect(sent, "sent by opening the panel").toEqual([]);
    await expect(page.getByText("The glossary is turned off on this deployment")).toBeVisible();
  });
}
