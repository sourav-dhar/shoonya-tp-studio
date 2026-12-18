const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const {
  ANNOTATOR,
  translationProject,
  translationTask,
  annotationWithText,
} = require("./support/lsfFixtures");

// V0-1 (docs/voice/tasks/V0-1.md, spec 3.6): the contract between the voice layer and the real Label Studio 1.4.0
// translation screen. Every test runs against the production build (npm package @heartexlabs/label-studio),
// with the API mocked. If one of them fails after a Label Studio upgrade, the voice layer's hook (spec 3.2-3.3)
// no longer works: fix the hook, not the test.

const SHAPE_A = 'textarea[name="output_text"]';
const SHAPE_B = '[data-testid="textarea-region"] textarea';

/**
 * Opens the annotator screen (`/projects/1/task/5`) of a translation project.
 * Returns the arrays the mocked API fills: `posts` (POST /annotation/ bodies) and `patches` (PATCH /annotation/<id>/).
 */
async function openAnnotator(page, { type = "MonolingualTranslation", task, annotations = [], fixtures = {} } = {}) {
  const posts = [];
  const patches = [];
  const project = translationProject(type);
  await mockApi(page, {
    fixtures: {
      "GET /users/account/me/fetch/": ANNOTATOR,
      "GET /projects/1": project,
      "GET /task/5": task || translationTask(),
      "GET /task/5/annotations": annotations,
      "GET /task/5/predictions": [],
      "POST /annotation": (request) => {
        posts.push(request.postDataJSON());
        return { id: 99 };
      },
      "PATCH /annotation/11": (request) => {
        patches.push(request.postDataJSON());
        return { id: 11 };
      },
      ...fixtures,
    },
  });
  await page.addInitScript((p) => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
    localStorage.setItem("projectData", JSON.stringify(p));
  }, project);
  await page.goto("/#/projects/1/task/5");
  return { posts, patches };
}

// Label Studio's own button: "Submit" on a new annotation, "Update" on a saved one. Both carry aria-label "submit".
const lsSubmit = (page) => page.getByRole("button", { name: "submit" });

test.describe("pins: what Label Studio and Shoonya do today", () => {
  test("pin: Shift+F in a committed translation line inserts \\footnote{} today", async ({ page }) => {
    // Spec 1.5: Shoonya's document-level OCR shortcut handler (LSF.jsx) is not limited to OCR projects. Its
    // focus listeners are attached to `.ant-typography` elements once a second, so a click in the line arms it.
    // V1-F6 limits the handler to OCR project types and flips this test (with a `Characterization-change:` trailer).
    await openAnnotator(page, { annotations: [annotationWithText(11, "abc")] });
    await expect(page.locator(SHAPE_B)).toHaveValue("abc");
    // Wait for the next listener round: it runs after the line exists, so it has attached the focus listeners to it.
    await page.waitForEvent("console", {
      predicate: (message) => /Setup focus listeners on/.test(message.text()),
      timeout: 15000,
    });
    await page.locator(SHAPE_B).click();
    // The click sets React state and the keydown handler is re-attached after the next render, so the first
    // Shift+F may still type a plain "F". Poll with a key press instead of sleeping a fixed time.
    await expect
      .poll(async () => {
        await page.keyboard.press("Shift+F");
        return page.locator(SHAPE_B).inputValue();
      })
      .toContain("\\footnote{}");
  });

  test("pin: the committed line is saved to Label Studio on blur only (no blur: the PATCH has the old text)", async ({ page }) => {
    // Spec 1.3: shape B keeps its text in local React state until blur. A script that writes the value and
    // submits without a blur sends the old text. (A person clicking a button blurs the line first.)
    const { patches } = await openAnnotator(page, { annotations: [annotationWithText(11, "পুরনো")] });
    await expect(page.locator(SHAPE_B)).toHaveValue("পুরনো");
    await page.locator(SHAPE_B).evaluate((element) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      setter.call(element, "পুরনো নতুন");
      element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: " নতুন" }));
    });
    // A synthetic click does not move focus, so the line is never blurred.
    await lsSubmit(page).dispatchEvent("click");
    await expect.poll(() => patches.length).toBe(1);
    expect(patches[0].result[0].value.text[0]).toBe("পুরনো");
  });

  for (const [name, route, role] of [
    ["reviewer", "/#/projects/1/review/5", 2],
    ["super checker", "/#/projects/1/SuperChecker/5", 3],
  ]) {
    test(`pin: the ${name} screen shows the translation as a committed line (shape B)`, async ({ page }) => {
      const project = translationProject("MonolingualTranslation");
      await mockApi(page, {
        fixtures: {
          "GET /users/account/me/fetch/": { ...ANNOTATOR, role },
          "GET /projects/1": project,
          "GET /task/5": translationTask(),
          "GET /task/5/annotations": [
            annotationWithText(11, "অনুবাদ", { completed_by: 2 }),
            annotationWithText(12, "অনুবাদ", {
              completed_by: 1,
              annotation_type: 2,
              annotation_status: "unreviewed",
              parent_annotation: 11,
            }),
            annotationWithText(13, "অনুবাদ", {
              completed_by: 1,
              annotation_type: 3,
              annotation_status: "unvalidated",
              parent_annotation: 12,
            }),
          ],
          "GET /task/5/predictions": [],
        },
      });
      await page.addInitScript((p) => {
        localStorage.setItem("shoonya_access_token", "a");
        localStorage.setItem("shoonya_refresh_token", "r");
        localStorage.setItem("email_id", "test@example.com");
        localStorage.setItem("projectData", JSON.stringify(p));
      }, project);
      await page.goto(route);
      await expect(page.locator(SHAPE_B)).toHaveCount(1, { timeout: 20000 });
      await expect(page.locator(SHAPE_A)).toHaveCount(0);
    });
  }
});
