// Phonetic typing in the transcription screen's own segment boxes (not Label Studio): the same box stays through
// switching, and Draft sends what it shows. "$$$" still opens the tag list.
const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const { projectOf, taskOf, annotationOf, ME } = require("./support/lsfFixtures");

const segment = { start_time: "00:00:00.000", end_time: "00:00:02.000", text: "আমি", speaker_id: "Speaker 0" };

async function open(page) {
  const rows = [annotationOf(21, { completed_by: 1, annotation_status: "draft", result: [segment] })];
  const api = await mockApi(page, {
    fixtures: {
      "GET /projects/1": projectOf("AudioTranscriptionEditing", { tgt_language: "Bengali" }),
      "GET /task/5": taskOf({ audio_url: "https://img.test/a.mp3", speakers_json: [{ speaker_id: 0, name: "A" }] }),
      "GET /task/5/annotations": rows,
      "GET /users/account/me/fetch": { ...ME, role: 1 },
    },
  });
  await page.route("https://img.test/**", (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
  });
  await page.goto("/#/projects/1/AudioTranscriptionLandingPage/5");
  const box = page.locator("textarea.auto-resizable-textarea").first();
  await expect(box).toHaveValue("আমি");
  return { api, box };
}

const saves = (api) =>
  api.calls
    .filter((call) => call.method === "PATCH" && new URL(call.url).pathname === "/annotation/21/")
    .map((call) => JSON.parse(call.body));

test("a segment types in Bengali and Draft sends what it shows", async ({ page }) => {
  const { api, box } = await open(page);
  await box.click();
  await box.evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
  await page.keyboard.type(" tumi", { delay: 20 });
  await expect(box).toHaveValue("আমি তুমি");
  await page.keyboard.press("Control+m");
  await expect(box).toBeFocused();
  await page.keyboard.type(" ok", { delay: 20 });
  await page.keyboard.press("Control+m");
  await page.keyboard.type(" jai", { delay: 20 });
  await expect(box).toHaveValue("আমি তুমি ok জাই");
  await page.locator("button").filter({ hasText: /^\s*Draft\s*$/ }).first().click();
  await expect.poll(() => saves(api).filter((s) => !s.auto_save).length).toBeGreaterThan(0);
  const last = saves(api).filter((s) => !s.auto_save).pop();
  expect(last.result.map((r) => r.text).filter(Boolean)).toEqual(["আমি তুমি ok জাই"]);
});

// The screen keeps its own undo list from what each change tells it: a key must reach it already converted, or its
// Undo would bring back half-Roman text.
test("the screen is never told the Roman key, only the converted text", async ({ page }) => {
  const { box } = await open(page);
  await box.click();
  await box.evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
  // Above React's root, so this runs after the screen's onChange and sees what it saw.
  await page.evaluate(() => {
    window.told = [];
    window.addEventListener("input", (event) => window.told.push(event.target.value));
  });
  await page.keyboard.type(" tumi", { delay: 20 });
  await expect(box).toHaveValue("আমি তুমি");
  const told = await page.evaluate(() => window.told);
  expect(told.filter((value) => /[a-z]/i.test(value))).toEqual([]);
});

test("$$$ still opens the tag list, and the tag name stays in Roman letters", async ({ page }) => {
  const { box } = await open(page);
  await box.click();
  await box.evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
  await page.keyboard.type(" $$$no", { delay: 20 });
  await expect(box).toHaveValue("আমি $$$no");
  await expect(page.getByRole("combobox", { name: "Select Tag" })).toBeVisible();
});
