// What an annotator, reviewer or super checker does on the Label Studio screen, with the mouse and the keyboard.
"use strict";
const { expect } = require("@playwright/test");

const screen = (page) => page.locator(".lsf-main-view").first();
const shownText = (page) => page.locator(".lsf-richtext__container").first();

/** Waits until Label Studio shows the task and has filled its controls from the saved row. */
async function ready(page, marker) {
  await expect(shownText(page)).toContainText(marker, { timeout: 30000 });
  await page.waitForTimeout(1500);
}

/** A radio button or checkbox by its label; Label Studio writes its key after it ("Keep[k]"). */
const option = (page, label) =>
  screen(page)
    .locator(".ant-radio-wrapper, .ant-checkbox-wrapper")
    .filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\[[^\\]]*\\])?$`) });

const pick = (page, label) => option(page, label).click();

const numberBox = (page) => screen(page).getByRole("spinbutton");
const textBox = (page) => screen(page).locator("textarea").first();

/** Picks the label, then drags the mouse over the nth (0 first) occurrence of `word` in the shown text. */
async function mark(page, label, word, nth = 0) {
  await screen(page).locator(".lsf-label").filter({ hasText: label }).first().click();
  const box = await shownText(page).evaluate(
    (el, [needle, skip]) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let seen = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let at = node.data.indexOf(needle); at >= 0; at = node.data.indexOf(needle, at + 1)) {
          if (seen++ !== skip) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + needle.length);
          // a long text is one text node: bring the word itself, not its box, to the middle of the window
          for (let box = el; box; box = box.parentElement) {
            if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))
              box.scrollTop += range.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2;
          }
          window.scrollBy(0, range.getBoundingClientRect().top - window.innerHeight / 2);
          const rects = [...range.getClientRects()].filter((r) => r.width > 0);
          const first = rects[0];
          const last = rects[rects.length - 1];
          return {
            from: { x: first.left + 0.5, y: first.top + first.height / 2 },
            to: { x: last.right - 0.5, y: last.top + last.height / 2 },
          };
        }
      }
      return null;
    },
    [word, nth]
  );
  expect(box, `"${word}" is in the shown text`).not.toBeNull();
  const before = (await highlighted(page)).length;
  await page.mouse.move(box.from.x, box.from.y);
  await page.mouse.down();
  await page.mouse.move(box.to.x, box.to.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await highlighted(page)).length, `"${word}" is marked`).toBeGreaterThan(before);
}

/** The marked words on screen, in text order (the label's name is generated content, not text). */
const highlighted = (page) =>
  shownText(page).evaluate((el) => [...el.querySelectorAll(".htx-highlight")].map((span) => span.textContent));

const saved = (page) =>
  page.waitForResponse(
    (r) =>
      ["POST", "PATCH"].includes(r.request().method()) &&
      /\/annotation\/(\d+\/)?$/.test(new URL(r.url()).pathname) &&
      !r.request().postDataJSON()?.auto_save // only a save the person asked for
  );

/**
 * Does `act`, which saves, and returns what was sent and answered. A stored save makes the app load the page again, or
 * (send back, reject, skip) go to another one: this returns only once that has happened, so that nothing read or
 * clicked afterwards belongs to the screen that is going away. A refused save leaves the page, and the caller, where
 * they are.
 */
async function send(page, act) {
  await page.evaluate(() => (window.__beforeSave = true));
  const from = page.url();
  const answered = saved(page);
  await act();
  const response = await answered;
  if (response.status() === 200) await page.waitForFunction((url) => !window.__beforeSave || location.href !== url, from);
  return { status: response.status(), sent: response.request().postDataJSON(), response };
}

const press = (page, button) => send(page, () => page.getByRole("button", { name: button }).click());

const update = (page) => press(page, "submit");

/** A verdict from the menu of "Accept" (reviewer) or "Validate" (super checker). */
const verdict = (page, button, item) =>
  send(page, async () => {
    await page.getByRole("button", { name: button }).click();
    await page.getByRole("menuitem", { name: item }).click();
  });

const accept = (page, how = "with No Changes") => verdict(page, /Accept/, how);
const validate = (page, how = "Validated No Changes") => verdict(page, /Validate/, how);
const revise = (page) => press(page, /Revise/);
const reject = (page) => press(page, /Reject/);
const draft = (page) => press(page, "Save task for later");

/** The marks of a save, by position. */
const marksOf = (sent) =>
  (sent.result || [])
    .filter((r) => r.type === "labels")
    .map(({ value: { start, end, text, labels } }) => ({ start, end, text, labels }))
    .sort((a, b) => a.start - b.start);

/** Offsets of `word` in `text` in code points: what the server cuts the text with. */
function at(text, word, label) {
  const units = text.indexOf(word);
  const start = [...text.slice(0, units)].length;
  return { start, end: start + [...word].length, text: word, labels: [label] };
}

module.exports = { screen, shownText, ready, option, pick, numberBox, textBox, mark, highlighted, update, draft, press, accept, validate, revise, reject, marksOf, at };
