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

// ---- The hook itself: the spike probe (src/voice/lab/SpikeProbe.jsx, only in builds with REACT_APP_VOICE_LAB=1) ----

const INSERTED = "পরীক্ষা";
const probe = (page) => page.getByTestId("voice-probe");
const probeResult = (page) => page.getByTestId("voice-probe-result");
const findField = async (page) => {
  await probe(page).getByRole("button", { name: "Find field" }).click();
};
const insertTestText = async (page) => {
  await probe(page).getByRole("button", { name: "Insert test text" }).click();
};

test.describe("contract: the hook on the real Label Studio build", () => {
  test("shape A: inserted text is in the POST /annotation/ body", async ({ page }) => {
    const { posts } = await openAnnotator(page);
    await expect(page.locator(SHAPE_A)).toBeVisible({ timeout: 20000 });
    await findField(page);
    await expect(probeResult(page)).toContainText("kind=input");
    await insertTestText(page);
    await expect(page.locator(SHAPE_A)).toHaveValue(`${INSERTED} `);
    await lsSubmit(page).click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0].result).toHaveLength(1);
    expect(posts[0].result[0].from_name).toBe("output_text");
    expect(posts[0].result[0].type).toBe("textarea");
    expect(posts[0].result[0].value.text[0]).toContain(INSERTED);
  });

  test("shape A with a machine-translation pre-fill: select all and replace", async ({ page }) => {
    const { posts } = await openAnnotator(page, {
      type: "TranslationEditing",
      task: translationTask({ machine_translation: "হ্যালো, আপনি কেমন আছেন?" }),
    });
    await expect(page.locator(SHAPE_A)).toHaveValue("হ্যালো, আপনি কেমন আছেন?", { timeout: 20000 });
    await page.locator(SHAPE_A).click();
    await page.keyboard.press("ControlOrMeta+A");
    await insertTestText(page); // the probe button takes focus; the textarea keeps its selection
    await expect(page.locator(SHAPE_A)).toHaveValue(`${INSERTED} `);
    await lsSubmit(page).click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0].result[0].value.text).toEqual([`${INSERTED} `]);
  });

  test("shape B: inserted text is in the PATCH body", async ({ page }) => {
    const { patches } = await openAnnotator(page, { annotations: [annotationWithText(11, "পুরনো")] });
    await expect(page.locator(SHAPE_B)).toHaveValue("পুরনো", { timeout: 20000 });
    await findField(page);
    await expect(probeResult(page)).toContainText("kind=region");
    await insertTestText(page);
    await expect(page.locator(SHAPE_B)).toHaveValue(new RegExp(INSERTED));
    // Blur, as a person does by clicking elsewhere: Label Studio stores the line on blur.
    await page.getByTestId("voice-probe").click({ position: { x: 2, y: 2 } });
    await lsSubmit(page).click();
    await expect.poll(() => patches.length).toBe(1);
    expect(patches[0].result[0].value.text[0]).toContain(INSERTED);
    expect(patches[0].result[0].from_name).toBe("output_text");
  });

  test("after Add the probe finds the committed line", async ({ page }) => {
    const { posts } = await openAnnotator(page);
    await expect(page.locator(SHAPE_A)).toBeVisible({ timeout: 20000 });
    await page.locator(SHAPE_A).fill("হ্যালো");
    await page.keyboard.press("Shift+Enter"); // the same as the Add button
    await expect(page.locator(SHAPE_A)).toHaveCount(0);
    await expect(page.locator(SHAPE_B)).toHaveValue("হ্যালো");
    await findField(page);
    await expect(probeResult(page)).toContainText("kind=region");
    await insertTestText(page);
    await page.getByTestId("voice-probe").click({ position: { x: 2, y: 2 } });
    await lsSubmit(page).click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0].result[0].value.text[0]).toContain(INSERTED);
    expect(posts[0].result[0].value.text[0]).toContain("হ্যালো");
  });

  test("after a task change the probe finds the new field", async ({ page }) => {
    const next = [];
    const { posts } = await openAnnotator(page, {
      fixtures: {
        "POST /projects/1/next": (request) => {
          next.push(request.postDataJSON());
          return { id: 6 };
        },
        "GET /task/6": translationTask({ input_text: "Second sentence." }, { id: 6 }),
        "GET /task/6/annotations": [],
        "GET /task/6/predictions": [],
      },
    });
    await page.addInitScript(() => localStorage.setItem("labelAll", "true"));
    await page.reload();
    await expect(page.locator(SHAPE_A)).toBeVisible({ timeout: 20000 });
    // Same document: the task change must not reload the page.
    await page.evaluate(() => {
      window.__sameDocument = true;
    });
    const oldField = await page.locator(SHAPE_A).elementHandle();
    await findField(page);
    await expect(probeResult(page)).toContainText("kind=input");
    await insertTestText(page);
    await lsSubmit(page).click();
    await expect.poll(() => posts.length).toBe(1);
    await page.waitForURL(/#\/projects\/1\/task\/6$/);
    expect(next[0].current_task_id).toBe(5);
    await expect(page.getByText("Second sentence.").first()).toBeVisible({ timeout: 20000 });
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    expect(await oldField.evaluate((element) => element.isConnected)).toBe(false); // Label Studio re-created the field
    await expect(page.locator(SHAPE_A)).toHaveValue("");
    await findField(page);
    await expect(probeResult(page)).toContainText("kind=input");
    await insertTestText(page);
    await lsSubmit(page).click();
    await expect.poll(() => posts.length).toBe(2);
    expect(posts[1].task).toBe(6);
    expect(posts[1].result[0].value.text[0]).toContain(INSERTED);
  });

  test("the probe is also on window for scripts", async ({ page }) => {
    await openAnnotator(page);
    await expect(page.locator(SHAPE_A)).toBeVisible({ timeout: 20000 });
    const found = await page.evaluate(() => window.__voiceProbe.find());
    expect(found).toMatchObject({ kind: "input", name: "output_text", disabled: false, readOnly: false });
  });
});
