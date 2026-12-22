const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const { projectOf, taskOf, annotationOf } = require("./support/lsfFixtures");
const { pwnedAnywhere, countAnywhere } = require("./support/frames");
const F = require("./support/customSchemaFixtures");

// SPIKE (pipeline card P0-1). Proves, in the real annotation screens and the vendored Label Studio 1.4.0 (npm
// build), how the label configs a server-side generator will emit (design spec B.4) render and behave.
// A test marked `FINDING:` pins behaviour that differs from what the spec assumed; the explanation is in
// docs/pipeline/p0-1-lsf-findings.md. Everything is mocked (no backend); only the CustomAnnotation project type
// name is new, and no frontend list knows it.

const userOf = (role) => ({
  id: 1,
  email: "annotator@a.test",
  first_name: "Test",
  last_name: "User",
  role,
  organization: { id: 1, title: "Test" },
});

/**
 * Opens one of the four annotation screens with `xml` as the project's label config and `data` as task data.
 * Every POST /annotation/ body is pushed on `posts`.
 */
async function openScreen(page, { xml, data, posts = [], route = "/#/projects/1/task/5", role = 1, annotations = [], ready }) {
  // These tests type Latin text (and hotkey letters) into the boxes: an English target, so that phonetic typing, which
  // follows the target language, stays out of the way. annotationPhonetic.spec.js covers a Bengali custom form.
  const project = projectOf("CustomAnnotation", { label_config: xml, revision_loop_count: 3, tgt_language: "en" });
  await mockApi(page, {
    fixtures: {
      "GET /projects/1": project,
      "GET /task/5": taskOf(data),
      "GET /task/5/annotations": annotations,
      "GET /task/5/predictions": [],
      "GET /users/account/me/fetch": userOf(role),
      "POST /annotation": (request) => {
        posts.push(request.postDataJSON());
        return { id: 99 };
      },
    },
  });
  await page.addInitScript((p) => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "annotator@a.test");
    localStorage.setItem("projectData", JSON.stringify(p));
  }, project);
  await page.goto(route);
  await (ready || page.getByRole("button", { name: "Submit" })).waitFor({ timeout: 20000 });
  return posts;
}

const radio = (page, text) => page.locator(".ant-radio-wrapper").filter({ hasText: text });
const checkbox = (page, text) => page.locator(".ant-checkbox-wrapper").filter({ hasText: text });
const checked = async (locator) => /-checked/.test((await locator.getAttribute("class")) || "");
const submit = (page) => page.getByRole("button", { name: "Submit" }).click();
const lsText = (page) => page.locator(".lsf-richtext__container");
const answers = (post) => Object.fromEntries((post.result || []).map((item) => [item.from_name, item]));
const lastPost = (posts) => posts[posts.length - 1];

/** The warning dialog Label Studio shows when a required control is empty. */
async function warning(page) {
  const dialog = page.locator(".ant-modal-confirm, .ant-modal").first();
  await dialog.waitFor({ timeout: 5000 });
  const text = await dialog.innerText();
  await page.getByRole("button", { name: "OK" }).first().click();
  return text;
}

/** Selects `word` (first occurrence) inside the Label Studio text the way a mouse selection does. */
async function selectWord(page, word) {
  return page.evaluate((w) => {
    const el = document.querySelector(".lsf-richtext__container");
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const at = node.data.indexOf(w);
      if (at >= 0) {
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + w.length);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
        return at; // UTF-16 index inside the text node
      }
    }
    return -1;
  }, word);
}

test.describe("keep or drop form", () => {
  test("keep/drop renders every control in the annotator screen", async ({ page }) => {
    await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world, a readable document.") });
    await expect(page.getByRole("heading", { name: "Document", exact: true })).toBeVisible();
    await expect(lsText(page)).toHaveText("Hello world, a readable document.");
    await expect(page.getByText("Source address: https://example.invalid/page")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Keep this document?" })).toBeVisible();
    await expect(radio(page, "Keep")).toBeVisible();
    await expect(radio(page, "Drop")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Content quality" })).toBeVisible();
    for (const label of ["1 - Very poor", "2", "3 - Acceptable", "4", "5 - Excellent"]) {
      await expect(radio(page, new RegExp(`^${label}`))).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: "Comment (optional)" })).toBeVisible();
    await expect(page.locator("textarea").first()).toBeVisible();
    // The reasons are hidden until Drop is chosen.
    await expect(page.getByText("Why drop it?")).toBeHidden();
    await expect(checkbox(page, "Spam or advertising")).toBeHidden();
    await page.screenshot({ path: test.info().outputPath("keep-drop-form.png"), fullPage: true });
    await test.info().attach("keep-drop-form", { path: test.info().outputPath("keep-drop-form.png"), contentType: "image/png" });
  });

  test("hotkey d selects Drop and reveals the reasons", async ({ page }) => {
    await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    await page.locator("body").click({ position: { x: 5, y: 300 } }); // focus the page body, not a control
    await page.keyboard.press("d");
    expect(await checked(radio(page, "Drop"))).toBe(true);
    await expect(page.getByText("Why drop it?")).toBeVisible();
    await expect(checkbox(page, "Spam or advertising")).toBeVisible();
    await page.keyboard.press("k");
    expect(await checked(radio(page, "Keep"))).toBe(true);
    await expect(page.getByText("Why drop it?")).toBeHidden();
  });

  test("hotkeys do not fire while typing in a text box", async ({ page }) => {
    await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    const box = page.locator("textarea").first();
    await box.click();
    // d, k and the digit hotkeys LS gives the scale; capital F, D, V are what the OCR shortcut handler in LSF.jsx watches.
    await page.keyboard.type("kd 5 Fish Dog Van");
    await expect(box).toHaveValue("kd 5 Fish Dog Van");
    expect(await checked(radio(page, "Keep"))).toBe(false);
    expect(await checked(radio(page, "Drop"))).toBe(false);
    expect(await checked(radio(page, /^1 - Very poor/))).toBe(false);
    expect(await checked(radio(page, /^5 - Excellent/))).toBe(false);
    await expect(page.getByText("Why drop it?")).toBeHidden();
  });

  test("a required question inside a hidden view does not block submit", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    await radio(page, "Keep").click();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    expect(Object.keys(answers(posts[0]))).toEqual(["q_decision"]);
  });

  test("a visible required question blocks submit with its message", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    await submit(page);
    expect(await warning(page)).toContain("Please answer: Keep this document?");
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("d");
    await submit(page);
    expect(await warning(page)).toContain("Please answer: Why drop it?");
    expect(posts).toEqual([]);
    await checkbox(page, "Wrong language").click();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
  });

  test("the result carries option codes, not labels", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    await radio(page, "Keep").click();
    await radio(page, /^4/).click();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    const a = answers(posts[0]);
    expect(a.q_decision).toMatchObject({ type: "choices", from_name: "q_decision", to_name: "f_text", value: { choices: ["keep"] } });
    expect(a.q_quality.value).toEqual({ choices: ["4"] });
    // LS also writes an id and an origin on each item; none of the extra keys is a label.
    expect(JSON.stringify(posts[0].result)).not.toContain("Keep");
    expect(JSON.stringify(posts[0].result)).not.toContain("Very poor");
  });

  test("answers of a question hidden again stay in the result", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    await radio(page, "Drop").click();
    await checkbox(page, "Spam or advertising").click();
    await checkbox(page, "Wrong language").click();
    await radio(page, "Keep").click(); // the reasons view hides again
    await expect(page.getByText("Why drop it?")).toBeHidden();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    const a = answers(posts[0]);
    // FINDING: LS keeps the values of controls inside a View that became hidden; the server must remove them (P3-1).
    expect(a.q_decision.value.choices).toEqual(["keep"]);
    expect(a.q_drop_reasons.value.choices).toEqual(["spam_ads", "wrong_language"]);
  });

  test("a number hotkey LS assigns to a hidden choice can tick it while it is hidden", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    // The four reasons have no hotkey in the XML: LS gives them 1-4 even while hidden; the scale gets 5-9.
    await expect(page.getByText("[5]")).toBeVisible();
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("k");
    await page.keyboard.press("1");
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    const a = answers(posts[0]);
    // FINDING: the digit hotkey of a choice inside a hidden View still works; the hidden question gets an answer.
    expect(a.q_drop_reasons?.value.choices).toEqual(["spam_ads"]);
  });

  test("text typed in the comment box and not added is still submitted", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    await radio(page, "Keep").click();
    await page.locator("textarea").first().fill("typed, not added");
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    // Pending text in the box is taken into the result by submit (no need to press Add first).
    expect(answers(posts[0]).q_note.value.text).toEqual(["typed, not added"]);

  });

  test("added comment text is saved as a one-item list", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData("Hello world.") });
    await radio(page, "Keep").click();
    await page.locator("textarea").first().fill("two\nlines");
    await page.getByRole("button", { name: "Add" }).click();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    expect(answers(posts[0]).q_note).toMatchObject({ type: "textarea", value: { text: ["two\nlines"] } });
  });
});

test.describe("translation correctness form", () => {
  const data = () => F.translationData("Where is the market?", "বাজার কোথায়?");

  test("the pre-filled translation is editable and saved", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.TRANSLATION_XML, data: data() });
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("e"); // Has errors: the corrected-translation box appears
    const corrected = page.locator("textarea").first();
    await expect(corrected).toBeVisible();
    await expect(corrected).toHaveValue("বাজার কোথায়?");
    await corrected.fill("বাজার কোথায় আছে?");
    await page.getByRole("button", { name: "Add" }).first().click();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    const a = answers(posts[0]);
    expect(a.q_corrected.value.text).toEqual(["বাজার কোথায় আছে?"]);
    expect(a.q_is_correct.value.choices).toEqual(["has_errors"]);
  });

  test("typing the option hotkeys inside the corrected-translation box does not change the choice", async ({ page }) => {
    await openScreen(page, { xml: F.TRANSLATION_XML, data: data() });
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("e");
    const corrected = page.locator("textarea").first();
    await corrected.fill("");
    await corrected.click();
    await page.keyboard.type("c e w 1 2");
    await expect(corrected).toHaveValue("c e w 1 2");
    expect(await checked(radio(page, "Has errors"))).toBe(true);
    await expect(corrected).toBeVisible(); // the view did not hide: the hotkeys did not switch the choice
  });

  test("a hidden pre-filled text box: is it in the result?", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.TRANSLATION_XML, data: data() });
    await radio(page, "Correct").click();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    const a = answers(posts[0]);
    // FINDING: the pre-filled TextArea writes its default into the result at load time even while its View is hidden,
    // so the server must strip it (P3-1) and the required flag does not apply to it (hidden).
    expect(a.q_corrected?.value.text).toEqual(["বাজার কোথায়?"]);
  });

  test("stars rating gives an integer", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.TRANSLATION_XML, data: data() });
    await radio(page, "Correct").click();
    await page.locator(".ant-rate-star").nth(3).locator("div").first().click();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    expect(answers(posts[0]).q_fluency).toMatchObject({ type: "rating", value: { rating: 4 } });
  });

  test("whenChoiceValue with two codes shows the view for either", async ({ page }) => {
    await openScreen(page, { xml: F.TRANSLATION_XML, data: data() });
    await expect(page.getByText("Corrected translation")).toBeHidden();
    await radio(page, "Wrong").click();
    await expect(page.getByText("Corrected translation")).toBeVisible();
    await expect(checkbox(page, "Omission")).toBeVisible();
    await radio(page, "Has errors").click();
    await expect(page.getByText("Corrected translation")).toBeVisible();
    await radio(page, "Correct").click();
    await expect(page.getByText("Corrected translation")).toBeHidden();
  });
});

test.describe("traps from the spec", () => {
  test("$name is substituted inside a Choice value", async ({ page }) => {
    await openScreen(page, { xml: F.PROBE_XML, data: F.keepDropData("Hello world.", "https://example.invalid/x") });
    // FINDING: LS replaces $f_url inside an option's value, so an owner string with `$` would leak task data into labels.
    await expect(radio(page, "Pay https://example.invalid/x now")).toBeVisible();
    await expect(radio(page, "Pay $f_url now")).toHaveCount(0);
  });

  test("an option whose displayed value is true is fine; an alias true or false blanks the form", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.PROBE_XML, data: F.keepDropData("Hello world.") });
    await radio(page, /^true/).click();
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    expect(answers(posts[0]).q_probe.value.choices).toEqual(["plain_true"]);
    for (const alias of ["true", "false"]) {
      const errors = [];
      const blank = await page.context().newPage();
      blank.on("pageerror", (error) => errors.push(error.message));
      await openScreen(blank, { xml: F.BOOLEAN_ALIAS_XML(alias), data: F.keepDropData("Hello world."), ready: blank.getByRole("button", { name: "Next" }) });
      await blank.waitForTimeout(1500);
      // FINDING: alias="true"/"false" becomes a boolean in the parsed config and the whole form fails to render
      // (a mobx-state-tree type error); the screen shows no question at all. Spec B.3 rule 3 is confirmed.
      expect(await blank.locator(".ant-radio-wrapper").count()).toBe(0);
      expect(await blank.getByRole("button", { name: "Submit" }).count()).toBe(0);
      expect(errors.join("|")).toContain("No matching type for union");
      await blank.close();
    }
  });

  test("a condition matches the alias and also the label", async ({ page }) => {
    await openScreen(page, { xml: F.PROBE_XML, data: F.keepDropData("Hello world.") });
    await expect(page.getByText("Visible when the code matches")).toBeHidden();
    await expect(page.getByText("Visible when the label matches")).toBeHidden();
    await radio(page, "Show by code").click();
    await expect(page.getByText("Visible when the code matches")).toBeVisible();
    await radio(page, "Show by label").click();
    await expect(page.getByText("Visible when the code matches")).toBeHidden();
    // FINDING: whenChoiceValue is matched against the alias AND the displayed value; the generator must always use codes
    // and the validator must refuse an option label equal to another option's code in the same question.
    await expect(page.getByText("Visible when the label matches")).toBeVisible();
  });

  test("a TextArea has no maximum length", async ({ page }) => {
    await openScreen(page, { xml: F.PROBE_XML, data: F.keepDropData("Hello world.") });
    const box = page.locator("textarea").first();
    await box.fill("0123456789ABCDEF");
    // FINDING: maxlength/maxLength on a TextArea is ignored (no attribute reaches the DOM); the server enforces max_chars.
    await expect(box).toHaveValue("0123456789ABCDEF");
    expect(await box.getAttribute("maxlength")).toBeNull();
  });
});

test.describe("spans and numbers", () => {
  test("span offsets", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.SPANS_XML, data: F.spansData(F.EMOJI_TEXT) });
    await page.getByText("Place", { exact: false }).first().click();
    const utf16 = await selectWord(page, "world");
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    const region = answers(posts[0]).q_entities;
    const codePoints = [...F.EMOJI_TEXT].indexOf("w"); // first "w" is the one in "world"
    expect(utf16).toBe(F.EMOJI_TEXT.indexOf("world"));
    expect(utf16).not.toBe(codePoints); // the emoji make the two indices differ (18 vs 14)
    expect(region).toMatchObject({ type: "labels", value: { text: "world", labels: ["place"] } });
    // FINDING: with the default granularity LS 1.4.0 reports Text offsets in CODE POINTS, not UTF-16 units as the
    // spec assumed; the normaliser must not convert them again.
    expect(region.value.start).toBe(codePoints);
    expect(region.value.end).toBe(codePoints + "world".length);
    expect([...F.EMOJI_TEXT].slice(region.value.start, region.value.end).join("")).toBe("world");
  });

  test("span offsets with word granularity", async ({ page }) => {
    const xml = F.SPANS_XML.replace('<Text name="f_text" value="$f_text"/>', '<Text name="f_text" value="$f_text" granularity="word"/>');
    const posts = await openScreen(page, { xml, data: F.spansData(F.EMOJI_TEXT) });
    await page.getByText("Place", { exact: false }).first().click();
    await selectWord(page, "world");
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    const region = answers(posts[0]).q_entities;
    test.info().annotations.push({ type: "word-granularity-region", description: JSON.stringify(region.value) });
    expect(region.value.text).toBe("world");
    // FINDING: with granularity="word" the offsets are also code points (same value as with the default granularity).
    expect([...F.EMOJI_TEXT].slice(region.value.start, region.value.end).join("")).toBe("world");
  });

  test("span offsets after a Bengali conjunct and in Latin-script text", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.SPANS_XML, data: F.spansData(`${F.BENGALI_ZWJ} ${F.KOKBOROK_LATIN}`) });
    await page.getByText("Person", { exact: false }).first().click();
    await selectWord(page, "দেখেছি");
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    const { start, end, text } = answers(posts[0]).q_entities.value;
    expect(text).toBe("দেখেছি");
    expect([...`${F.BENGALI_ZWJ} ${F.KOKBOROK_LATIN}`].slice(start, end).join("")).toBe("দেখেছি");
  });

  test("a number question gives a number", async ({ page }) => {
    const posts = await openScreen(page, { xml: F.SPANS_XML, data: F.spansData("Anything.") });
    await page.locator("input[type=number], .ant-input-number-input").first().fill("7");
    await page.keyboard.press("Tab");
    await submit(page);
    await expect.poll(() => posts.length).toBe(1);
    expect(answers(posts[0]).q_count).toMatchObject({ type: "number", value: { number: 7 } });
  });
});

test.describe("hostile and large task data", () => {
  test("hostile document is shown as text", async ({ page }) => {
    const hostile = F.hostileDocument(50000);
    const started = Date.now();
    await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData(hostile, "javascript:window.__pwned=1") });
    await expect(lsText(page)).toContainText("the literal text $f_url must stay literal");
    const firstRender = Date.now() - started;
    await page.waitForTimeout(1500);
    expect(await pwnedAnywhere(page)).toEqual([]);
    await expect(lsText(page)).toContainText("<img src=x onerror=window.__pwned=1>");
    // FINDING: LS (RichText model setRemoteValue) replaces <script ...>...</script> and <iframe> in the value with the
    // text "<ls-stub></ls-stub>" BEFORE display. It is shown as plain text and is harmless, but the displayed text is
    // not the stored text, and span offsets are counted in the displayed text.
    await expect(lsText(page)).toContainText("<ls-stub></ls-stub>");
    await expect(lsText(page)).not.toContainText("<script>");
    await expect(lsText(page)).toContainText('<a href="javascript:window.__pwned=1">link</a>');
    await expect(lsText(page)).toContainText("the literal text $f_url must stay literal"); // task data is never re-substituted
    expect(await lsText(page).locator("a, img, script, iframe, svg").count()).toBe(0);
    expect(await countAnywhere(page, "[onerror], [onload], img[src='x']")).toBe(0);
    // The URL (metadata Header) is text, not a link.
    await expect(page.getByText("Source address: javascript:window.__pwned=1")).toBeVisible();
    expect(await page.locator("a[href^='javascript']").count()).toBe(0);
    expect(firstRender).toBeLessThan(10000); // CI bound; the measured numbers are in the findings
    test.info().annotations.push({ type: "render-50k-ms", description: String(firstRender) });
  });

  test("a 20,000-character document renders about as fast as a one-line document", async ({ browser }) => {
    // Each size gets its own page: a second goto to the same hash route would not reload anything.
    const timed = async (size) => {
      const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
      const page = await context.newPage();
      const started = Date.now();
      await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData(F.hostileDocument(size)) });
      await expect(lsText(page)).toContainText("HyperText");
      await page.waitForFunction((n) => document.querySelector(".lsf-richtext__container").textContent.length >= n - 30, size);
      const elapsed = Date.now() - started;
      await context.close();
      return elapsed;
    };
    const small = await timed(100);
    const twenty = await timed(20000);
    test.info().annotations.push({ type: "render-ms", description: `100 chars: ${small}; 20,000 chars: ${twenty}` });
    expect(twenty).toBeLessThan(10000);
    expect(twenty - small).toBeLessThan(3000);
  });
});

test.describe("other screens", () => {
  test("the review screen shows the annotator's answers", async ({ page }) => {
    const annotatorResult = [
      { id: "a1", from_name: "q_decision", to_name: "f_text", type: "choices", origin: "manual", value: { choices: ["drop"] } },
      { id: "a2", from_name: "q_drop_reasons", to_name: "f_text", type: "choices", origin: "manual", value: { choices: ["spam_ads", "wrong_language"] } },
      { id: "a3", from_name: "q_quality", to_name: "f_text", type: "choices", origin: "manual", value: { choices: ["2"] } },
    ];
    await openScreen(page, {
      xml: F.KEEP_DROP_XML,
      data: F.keepDropData("Hello world."),
      route: "/#/projects/1/review/5",
      role: 2,
      annotations: [
        annotationOf(11, { completed_by: 2, result: annotatorResult }),
        annotationOf(12, { completed_by: 1, annotation_type: 2, annotation_status: "unreviewed", parent_annotation: 11 }),
      ],
      ready: page.locator(".lsf-richtext__container"),
    });
    expect(await checked(radio(page, "Drop"))).toBe(true);
    expect(await checked(radio(page, "Keep"))).toBe(false);
    expect(await checked(checkbox(page, "Spam or advertising"))).toBe(true);
    expect(await checked(checkbox(page, "Wrong language"))).toBe(true);
    expect(await checked(checkbox(page, "Machine-generated"))).toBe(false);
    expect(await checked(radio(page, /^2/))).toBe(true);
    await page.screenshot({ path: test.info().outputPath("review-form.png"), fullPage: true });
    await test.info().attach("review-form", { path: test.info().outputPath("review-form.png"), contentType: "image/png" });
  });

  for (const [name, route, role] of [
    ["super checker", "/#/projects/1/SuperChecker/5", 3],
    ["all tasks", "/#/projects/1/Alltask/5", 5],
  ]) {
    test(`the ${name} screen renders the generated form with the saved answers`, async ({ page }) => {
      const result = [
        { id: "a1", from_name: "q_decision", to_name: "f_text", type: "choices", origin: "manual", value: { choices: ["drop"] } },
        { id: "a2", from_name: "q_drop_reasons", to_name: "f_text", type: "choices", origin: "manual", value: { choices: ["boilerplate"] } },
      ];
      await openScreen(page, {
        xml: F.KEEP_DROP_XML,
        data: F.keepDropData("Hello world."),
        route,
        role,
        annotations: [
          annotationOf(11, { completed_by: 2, result }),
          annotationOf(12, { completed_by: 1, annotation_type: 2, annotation_status: "accepted", parent_annotation: 11, result }),
          annotationOf(13, { completed_by: 1, annotation_type: 3, annotation_status: "unvalidated", parent_annotation: 12, result }),
        ],
        ready: page.locator(".lsf-richtext__container"),
      });
      await expect(page.getByRole("heading", { name: "Keep this document?" })).toBeVisible();
      expect(await checked(radio(page, "Drop"))).toBe(true);
      expect(await checked(checkbox(page, "Menus, cookie notices"))).toBe(true);
    });
  }

  test("360 px: no horizontal scroll in the form area", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openScreen(page, { xml: F.KEEP_DROP_XML, data: F.keepDropData(F.hostileDocument(3000)) });
    await radio(page, "Drop").click();
    const widths = await page.evaluate(() => {
      const form = document.querySelector(".lsf-main-content, .lsf-annotation, .lsf-main-view") || document.body;
      return { form: [form.scrollWidth, form.clientWidth], page: [document.documentElement.scrollWidth, document.documentElement.clientWidth] };
    });
    await page.screenshot({ path: test.info().outputPath("form-360.png"), fullPage: true });
    await test.info().attach("form-360", { path: test.info().outputPath("form-360.png"), contentType: "image/png" });
    expect(widths.form[0]).toBeLessThanOrEqual(widths.form[1]);
    test.info().annotations.push({ type: "widths-360", description: JSON.stringify(widths) });
  });
});
