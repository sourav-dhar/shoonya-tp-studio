// Helpers for the custom form specs: a saved server that can refuse, a text selection the way a mouse makes it, and a
// proof that the page was not reloaded.
const { openScreen } = require("./annotationScreen");
const { expect } = require("@playwright/test");
const { taskOf } = require("./lsfFixtures");

/**
 * Opens a task screen of a CustomAnnotation project. `refuse` holds the answers still to be refused, one per write:
 * push `{ status, body }` and the next POST or PATCH gets it. `sent` lists every write body with its method.
 * A POST that is not refused adds the row, so a reload shows it.
 */
async function openCustom(page, { xml, data, rows = [], ...rest }) {
  const refuse = [];
  const sent = [];
  await openScreen(page, {
    type: "CustomAnnotation",
    config: xml,
    data,
    rows,
    project: { tgt_language: "en", revision_loop_count: 3 },
    ...rest,
  });
  // Registered after mockApi's, so it sees a write first; `fallback` hands it on.
  await page.route("http://api.test/annotation/**", async (route) => {
    const request = route.request();
    const method = request.method();
    if (method !== "POST" && method !== "PATCH") return route.fallback();
    const body = request.postDataJSON();
    sent.push({ method, ...body });
    const refusal = refuse.shift();
    if (refusal) {
      return route.fulfill({
        status: refusal.status,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(refusal.body),
      });
    }
    if (method === "POST") {
      rows.push({ id: 21, task: 5, completed_by: 1, annotation_type: 1, parent_annotation: null, annotation_notes: "", review_notes: "", lead_time: 1, result: body.result, annotation_status: body.annotation_status });
      return route.fulfill({ status: 201, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(rows[0]) });
    }
    return route.fallback();
  });
  return { refuse, sent, rows };
}

const refusal = (message) => ({ status: 400, body: { message } });

/** Selects the `nth` (0 first) occurrence of `word` in the Label Studio text and lets go of the mouse. */
async function selectWord(page, word, nth = 0) {
  const found = await page.evaluate(
    ([w, skip]) => {
      const el = document.querySelector(".lsf-richtext__container");
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      let seen = 0;
      while ((node = walker.nextNode())) {
        for (let at = node.data.indexOf(w); at >= 0; at = node.data.indexOf(w, at + 1)) {
          if (seen++ !== skip) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + w.length);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
          return true;
        }
      }
      return false;
    },
    [word, nth]
  );
  expect(found, `"${word}" is in the shown text`).toBe(true);
}

/** Picks the label, then marks the word with it. */
async function mark(page, label, word, nth) {
  await page.locator(".lsf-labels .lsf-label, .lsf-label").filter({ hasText: label }).first().click();
  await selectWord(page, word, nth);
  await page.waitForTimeout(200);
}

/** The words that are highlighted on screen, in text order. */
const highlighted = (page) =>
  page.evaluate(() => {
    const spans = [...document.querySelectorAll(".lsf-richtext__container .htx-highlight")];
    return spans.map((span) => {
      // the label name Label Studio writes into the highlight is generated content, not text
      return span.textContent;
    });
  });

const flagPage = (page) => page.evaluate(() => (window.__notReloaded = true));
// A reload would have happened well within this; then the flag is gone.
async function expectNotReloaded(page) {
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__notReloaded)).toBe(true);
}
const expectReloaded = (page) =>
  expect.poll(() => page.evaluate(() => window.__notReloaded === true).catch(() => true)).toBe(false);

/** Offsets of `word` in `text` in code points: what the server slices the text with. */
function at(text, word, from = 0) {
  const units = text.indexOf(word, from);
  const start = [...text.slice(0, units)].length;
  return { start, end: start + [...word].length, text: word };
}


/** The next task (6), whose saved row holds an answer the form cannot show: auto-save is off on it from the start. */
function unshowableNext(rows) {
  const fixtures = {
    "GET /task/6": taskOf({ text: "Task six." }, { id: 6, revision_loop_count: { super_check_count: 0 } }),
    "GET /task/6/annotations": () => rows,
    "GET /task/6/predictions": [],
  };
  return fixtures;
}

/** Holds the next PATCH of `rowId` back until `release()`, then refuses it. */
async function lateRefusal(page, rowId, message) {
  let release;
  const released = new Promise((resolve) => (release = resolve));
  const held = [];
  await page.route(`http://api.test/annotation/${rowId}/`, async (route) => {
    if (route.request().method() !== "PATCH" || held.length) return route.fallback();
    held.push(route.request().postDataJSON());
    await released;
    return route.fulfill({
      status: 400,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ message }),
    });
  });
  return { held, release };
}

module.exports = {
  openCustom,
  refusal,
  selectWord,
  mark,
  highlighted,
  flagPage,
  expectNotReloaded,
  expectReloaded,
  at,
  unshowableNext,
  lateRefusal,
};
