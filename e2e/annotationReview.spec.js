// Saves on the review and super check screens, and auto-save from one task to the next on all three task screens.
// No save may lose, overwrite or misdirect what is stored.
const { test, expect } = require("@playwright/test");
const {
  openScreen,
  button,
  tick,
  hideTab,
  audited,
  choices,
  textarea,
  annotationOf,
} = require("./support/annotationScreen");
const { taskOf } = require("./support/lsfFixtures");

const NOTES = JSON.stringify({ ops: [{ insert: "please check line two\n" }] });
const NOTICE = "Some saved answers cannot be shown";

const settle = (page) => page.waitForTimeout(1500);
const showTab = (page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });

// Each screen: the rows of one task, `base` being 20 for task 5 and 30 for task 6, and the one this user writes.
const SCREENS = {
  annotator: {
    screen: "task",
    role: 1,
    stage: 1,
    own: 1,
    notes: "annotation_notes",
    submit: "Update",
    rows: (base, own = {}) => [
      annotationOf(base + 1, { completed_by: 1, annotation_status: "draft", result: audited(), ...own }),
    ],
  },
  reviewer: {
    screen: "review",
    role: 2,
    stage: 2,
    own: 2,
    notes: "review_notes",
    submit: null,
    rows: (base, own = {}) => [
      annotationOf(base + 1, { completed_by: 2, result: audited() }),
      annotationOf(base + 2, {
        completed_by: 1,
        annotation_type: 2,
        annotation_status: "draft",
        parent_annotation: base + 1,
        result: audited(),
        ...own,
      }),
    ],
  },
  "super checker": {
    screen: "SuperChecker",
    role: 3,
    stage: 3,
    own: 3,
    notes: "supercheck_notes",
    submit: null,
    rows: (base, own = {}) => [
      annotationOf(base + 1, { completed_by: 2, result: audited() }),
      annotationOf(base + 2, {
        completed_by: 3,
        annotation_type: 2,
        annotation_status: "accepted",
        parent_annotation: base + 1,
        result: audited(),
      }),
      annotationOf(base + 3, {
        completed_by: 1,
        annotation_type: 3,
        annotation_status: "draft",
        parent_annotation: base + 2,
        result: audited(),
        ...own,
      }),
    ],
  },
};

const open = (page, name, own, more = {}) => {
  const { screen, role, stage, rows } = SCREENS[name];
  return openScreen(page, { screen, role, stage, rows: rows(20, own), ...more });
};

// Task 6, which "next task" hands out after task 5.
function secondTask(name, own = {}) {
  const rows = SCREENS[name].rows(30, own);
  const fixtures = {
    "POST /projects/1/next": { id: 6 },
    "GET /task/6": taskOf({ text: "Task six." }, { id: 6, revision_loop_count: {} }),
    "GET /task/6/annotations": () => rows,
    "GET /task/6/predictions": [],
  };
  for (const row of rows) fixtures[`PATCH /annotation/${row.id}`] = row;
  return { rows, fixtures };
}

// Every write to an annotation row is answered with an error.
async function failWrites(page) {
  const refused = [];
  await page.route("http://api.test/annotation/**", (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    refused.push(route.request().postDataJSON());
    return route.fulfill({
      status: 500,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: "{}",
    });
  });
  return refused;
}

const nextRequests = (page) => {
  const asked = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/projects/1/next")) asked.push(request.url());
  });
  return asked;
};

const skip = (page) => page.locator("button").filter({ hasText: /^\s*Skip\s*$/ }).first().click();
const autoSaveNotice = (page) => page.getByText(/Auto-save (is )?enabled for this scenario/);

for (const name of ["reviewer", "super checker"]) {
  const { notes, own } = SCREENS[name];

  test(`${name}: Skip keeps the saved answers and saves the notes as notes`, async ({ page }) => {
    const saved = audited();
    const { writes, rows } = await open(page, name, { [notes]: NOTES });
    await skip(page);
    await expect.poll(() => writes().length).toBe(1);
    expect(writes()[0]).toMatchObject({ path: `/annotation/${20 + own}/`, annotation_status: "skipped", task_id: "5" });
    expect(writes()[0]).not.toHaveProperty("result");
    expect(JSON.parse(writes()[0][notes]).ops[0].insert).toContain("please check line two");
    expect(rows[own - 1].result).toEqual(saved);
  });

  test(`${name}: auto-save of a skipped row still sends the answers`, async ({ page }) => {
    const { writes } = await open(page, name, { annotation_status: "skipped", result: [] });
    await hideTab(page);
    await expect.poll(() => writes().length).toBe(1);
    expect(writes()[0]).toMatchObject({ annotation_status: "skipped", auto_save: true });
    expect(Array.isArray(writes()[0].result)).toBe(true);
  });

  for (const [action, act] of [
    ["Draft", (page) => button(page, "Draft").click()],
    ["Skip", skip],
  ]) {
    test(`${name}: a ${action} the server refuses is shown, and the task stays open`, async ({ page }) => {
      await open(page, name);
      const refused = await failWrites(page);
      const asked = nextRequests(page);
      await page.evaluate(() => {
        localStorage.setItem("labelAll", "true");
        window.__stayed = true;
      });
      await act(page);
      await expect(page.getByText("Error in saving annotation")).toBeVisible();
      await settle(page);
      expect(refused).toHaveLength(1);
      expect(asked).toEqual([]);
      expect(await page.evaluate(() => [window.__stayed, location.hash])).toEqual([true, expect.stringContaining("/5")]);
    });
  }

  test(`${name}: an auto-save the server refuses is shown`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await open(page, name);
    const refused = await failWrites(page);
    await hideTab(page);
    await expect(page.getByText("Error in autosaving annotation")).toBeVisible();
    expect(refused).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test(`${name}: a row with an answer the screen cannot show is not auto-saved`, async ({ page }) => {
    const result = [...audited(), textarea("a_box_the_config_lost", "x1", ["kept"])];
    const { writes, rows } = await open(page, name, { result });
    await expect(page.getByText(NOTICE)).toBeVisible();
    await expect(autoSaveNotice(page)).toHaveCount(0);
    await hideTab(page);
    await settle(page);
    expect(writes()).toEqual([]);
    expect(rows[own - 1].result).toHaveLength(4);
  });
}

for (const name of Object.keys(SCREENS)) {
  const { own, notes, submit } = SCREENS[name];

  test(`${name}: label all: auto-save is on again for the next task`, async ({ page }) => {
    const second = secondTask(name);
    const { writes } = await open(page, name, {}, { fixtures: second.fixtures });
    await page.evaluate(() => localStorage.setItem("labelAll", "true"));
    // The annotator screen's Update; the others have only Draft, Revise and Accept.
    await button(page, submit || "Draft").click();
    await expect(page).toHaveURL(/\/6$/);
    await expect(page.getByText("Task six.").first()).toBeVisible();
    await expect(autoSaveNotice(page)).toBeVisible();
    await settle(page);
    await hideTab(page);
    await expect.poll(() => writes().length).toBe(2);
    expect(writes()[1]).toMatchObject({ path: `/annotation/${30 + own}/`, task_id: "6", auto_save: true });
  });

  test(`${name}: after a row the screen cannot show, the next task is auto-saved again`, async ({ page }) => {
    const second = secondTask(name);
    const result = [...audited(), textarea("a_box_the_config_lost", "x1", ["kept"])];
    const { writes } = await open(page, name, { result }, { fixtures: second.fixtures });
    await button(page, "Next").click();
    await expect(page.getByText("Task six.").first()).toBeVisible();
    await expect(autoSaveNotice(page)).toBeVisible();
    await expect(page.getByText(NOTICE)).toHaveCount(0);
    await settle(page);
    await hideTab(page);
    await expect.poll(() => writes().length).toBe(1);
    expect(writes()[0]).toMatchObject({ path: `/annotation/${30 + own}/`, task_id: "6" });
  });

  // The backend writes these into the task's data for OCR categorisation projects.
  test(`${name}: the next task's save does not carry the last task's language and domain`, async ({ page }) => {
    const second = secondTask(name);
    const { writes } = await open(page, name, {}, { fixtures: second.fixtures, data: { ocr_domain: "news" } });
    await hideTab(page);
    await expect.poll(() => writes().length).toBe(1);
    expect(writes()[0]).toMatchObject({ languages: ["Kokborok"], ocr_domain: "news" });
    await showTab(page);
    await button(page, "Next").click();
    await expect(page.getByText("Task six.").first()).toBeVisible();
    await settle(page);
    await hideTab(page);
    await expect.poll(() => writes().length).toBe(2);
    expect(writes()[1]).toMatchObject({ task_id: "6", languages: [] });
    expect(writes()[1]).not.toHaveProperty("ocr_domain");
  });

  // While the next task loads, the last one is still on screen but its notes box has been emptied.
  for (const [when, fire] of [
    ["the tab is hidden", hideTab],
    ["the timer runs", (page) => page.clock.fastForward(61000)],
  ]) {
    test(`${name}: nothing is auto-saved while the next task loads and ${when}`, async ({ page }) => {
      if (when === "the timer runs") await page.clock.install();
      const second = secondTask(name);
      let release;
      const held = new Promise((resolve) => (release = resolve));
      const { writes } = await open(page, name, { [notes]: NOTES }, { fixtures: second.fixtures });
      await page.route("http://api.test/task/6/annotations/", async (route) => {
        await held;
        return route.fallback();
      });
      await button(page, "Next").click();
      await expect(page).toHaveURL(/\/6$/);
      await fire(page);
      await settle(page);
      expect(writes()).toEqual([]);
      release();
      // and the next task is auto-saved once it is there
      await expect(page.getByText("Task six.").first()).toBeVisible();
      await showTab(page);
      await settle(page);
      await hideTab(page);
      await expect.poll(() => writes().length).toBeGreaterThan(0);
      for (const write of writes()) expect(write).toMatchObject({ path: `/annotation/${30 + own}/`, task_id: "6" });
    });
  }
}

// Draft reads the stored row first. What it sends must be what was on screen at the click, wherever the user went since.
for (const name of Object.keys(SCREENS)) {
  const { screen, own, notes } = SCREENS[name];

  test(`${name}: leaving the task during a Draft does not change what is saved`, async ({ page }) => {
    const second = secondTask(name);
    const { writes } = await open(page, name, { [notes]: NOTES }, { fixtures: second.fixtures });
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route("http://api.test/task/5/annotations/", async (route) => {
      await held;
      return route.fallback();
    });
    await button(page, "Draft").click();
    await page.evaluate((hash) => (window.location.hash = hash), `#/projects/1/${screen}/6`);
    await expect(page.getByText("Task six.").first()).toBeVisible();
    release();
    await expect.poll(() => writes().length).toBe(1);
    expect(writes()[0]).toMatchObject({ path: `/annotation/${20 + own}/`, task_id: "5", annotation_status: "draft" });
    expect(JSON.parse(writes()[0][notes]).ops[0].insert).toContain("please check line two");
  });

  test(`${name}: Next then Back before the next task loads auto-saves nothing`, async ({ page }) => {
    const second = secondTask(name);
    const { writes } = await open(page, name, { [notes]: NOTES }, { fixtures: second.fixtures });
    let release;
    const held = new Promise((resolve) => (release = resolve));
    for (const task of [5, 6]) {
      await page.route(`http://api.test/task/${task}/annotations/`, async (route) => {
        await held;
        return route.fallback();
      });
    }
    await button(page, "Next").click();
    await expect(page).toHaveURL(/\/6$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/5$/);
    await hideTab(page);
    await settle(page);
    expect(writes()).toEqual([]);
    release();
  });
}

// After the last task, the notes are emptied a second before the screen is left.
for (const name of Object.keys(SCREENS)) {
  const { notes } = SCREENS[name];

  for (const [action, act] of [
    ["Next", (page) => button(page, "Next").click()],
    ["Skip", skip],
  ]) {
    test(`${name}: ${action} on the last task, then leaving the tab, auto-saves no empty note`, async ({ page }) => {
      const { writes } = await open(page, name, { [notes]: NOTES });
      await page.evaluate(() => localStorage.setItem("labelAll", "true"));
      await act(page);
      await expect(page.getByText("No more tasks to label")).toBeVisible();
      const before = writes().length;
      await hideTab(page);
      await page.waitForTimeout(700);
      expect(writes().slice(before)).toEqual([]);
    });
  }
}

// A skipped or sent back row keeps the user's own answers while the screen shows the ones below it.
for (const [name, status] of [
  ["reviewer", "skipped"],
  ["reviewer", "to_be_revised"],
  ["super checker", "skipped"],
]) {
  const { own } = SCREENS[name];

  test(`${name}: reopening a ${status} row does not auto-save the other answers over its own`, async ({ page }) => {
    const mine = [...audited().slice(0, 2), textarea("corrected_text", "t1", ["my own draft"])];
    const { writes, rows } = await open(page, name, { annotation_status: status, result: mine });
    await expect(page.getByText("Auto-save is off to keep the answers you saved")).toBeVisible();
    await expect(autoSaveNotice(page)).toHaveCount(0);
    await hideTab(page);
    await settle(page);
    expect(writes()).toEqual([]);
    expect(rows[own - 1].result).toEqual(mine);
  });
}

// The annotator screen fills the notes box with a request of its own, which can be slow or fail.
async function openSecondTaskWithSlowNotes(page, answer) {
  const second = secondTask("annotator", { annotation_notes: NOTES });
  const { writes, rows } = await open(page, "annotator", {}, { fixtures: second.fixtures });
  let asked = 0;
  await page.route("http://api.test/task/6/annotations/", async (route) => {
    asked += 1;
    // the first request loads the screen, the second fills the notes box
    if (asked === 2) return answer(route);
    return route.fallback();
  });
  await button(page, "Next").click();
  await expect(page.getByText("Task six.").first()).toBeVisible();
  await expect.poll(() => asked).toBeGreaterThan(1);
  await settle(page);
  return { writes, rows: second.rows };
}

test("annotator: nothing is auto-saved before the notes box is filled", async ({ page }) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  const { writes } = await openSecondTaskWithSlowNotes(page, async (route) => {
    await held;
    return route.fallback();
  });
  await hideTab(page);
  await settle(page);
  expect(writes()).toEqual([]);
  release();
  await settle(page);
  await showTab(page);
  await settle(page);
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  expect(JSON.parse(writes()[0].annotation_notes).ops[0].insert).toContain("please check line two");
});

test("annotator: a Draft before the notes box is filled leaves the stored notes alone", async ({ page }) => {
  const { writes } = await openSecondTaskWithSlowNotes(page, () => new Promise(() => {}));
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0]).toMatchObject({ path: "/annotation/31/", annotation_status: "draft" });
  expect(writes()[0]).not.toHaveProperty("annotation_notes");
});

test("annotator: when the notes cannot be read, the screen says so and auto-saves nothing", async ({ page }) => {
  const { writes } = await openSecondTaskWithSlowNotes(page, (route) =>
    route.fulfill({ status: 500, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" })
  );
  await expect(page.getByText("The saved notes could not be loaded")).toBeVisible();
  await hideTab(page);
  await settle(page);
  expect(writes()).toEqual([]);
});

// The server refuses to auto-save finished work. Now that a refusal is shown, do not ask.
for (const [name, finished, taskStatus] of [
  ["reviewer", "accepted", "reviewed"],
  ["super checker", "validated", "super_checked"],
]) {
  test(`${name}: a reopened ${finished} row is not auto-saved`, async ({ page }) => {
    const { writes } = await open(page, name, { annotation_status: finished }, { task: { task_status: taskStatus } });
    await expect(autoSaveNotice(page)).toHaveCount(0);
    await hideTab(page);
    await settle(page);
    expect(writes()).toEqual([]);
  });
}

// Read-only state is the task's, not the screen's.
for (const [name, readOnly] of [
  [
    "annotator",
    () => [
      annotationOf(21, { completed_by: 1, result: audited() }),
      annotationOf(22, { completed_by: 3, annotation_type: 2, annotation_status: "accepted", parent_annotation: 21, result: audited() }),
    ],
  ],
  [
    "reviewer",
    () => [
      ...SCREENS.reviewer.rows(20, { annotation_status: "accepted" }),
      annotationOf(23, { completed_by: 3, annotation_type: 3, annotation_status: "validated", parent_annotation: 22, result: audited() }),
    ],
  ],
]) {
  const { screen, role, stage } = SCREENS[name];

  test(`${name}: after a read-only task, the next task can be saved`, async ({ page }) => {
    const second = secondTask(name);
    await openScreen(page, { screen, role, stage, rows: readOnly(), fixtures: second.fixtures });
    await expect(page.getByText(/read only mode/)).toBeVisible();
    await expect(autoSaveNotice(page)).toHaveCount(0);
    await button(page, "Next").click();
    await expect(page.getByText("Task six.").first()).toBeVisible();
    await expect(autoSaveNotice(page)).toBeVisible();
    await expect(page.getByText(/read only mode/)).toHaveCount(0);
    await expect(button(page, "Draft")).toBeVisible();
  });
}

// A second tab that was loaded before the work was submitted must not put it back to draft.
for (const [name, submitted] of [
  ["annotator", "labeled"],
  ["reviewer", "accepted"],
  ["super checker", "validated"],
]) {
  const { own } = SCREENS[name];

  test(`${name}: Draft in a stale tab does not overwrite the ${submitted} answer`, async ({ page }) => {
    const { writes, rows } = await open(page, name);
    // the other tab submits
    Object.assign(rows[own - 1], { annotation_status: submitted, result: audited() });
    await tick(page, "Wrong script");
    await button(page, "Draft").click();
    await expect(page.getByText("Nothing was saved: this task was saved elsewhere")).toBeVisible();
    await settle(page);
    expect(writes()).toEqual([]);
    expect(rows[own - 1].annotation_status).toBe(submitted);
  });
}

const AUDIO = `<View>
  <Labels name="labels" toName="audio_url"><Label value="Speaker 0"/></Labels>
  <AudioPlus name="audio_url" value="$audio_url"/>
  <TextArea name="transcribed_json" transcription="true" toName="audio_url" rows="2" editable="false" maxSubmissions="1" perRegion="true" required="true"/>
</View>`;

const segment = (from_name, type, value) => ({
  id: "s1",
  from_name,
  to_name: "audio_url",
  type,
  origin: "manual",
  value: { start: 0.1, end: 0.5, ...value },
});

// A short silent WAV.
function silence() {
  const samples = 8000;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

async function openAudioReview(page, text) {
  await page.route("https://audio.test/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "audio/wav",
      headers: { "access-control-allow-origin": "*" },
      body: silence(),
    })
  );
  const result = [
    segment("labels", "labels", { labels: ["Speaker 0"] }),
    segment("transcribed_json", "textarea", { text }),
  ];
  return openScreen(page, {
    screen: "review",
    role: 2,
    stage: 2,
    type: "AudioTranscriptionEditing",
    config: AUDIO,
    data: { audio_url: "https://audio.test/a.wav" },
    rows: [
      annotationOf(21, { completed_by: 2, result }),
      annotationOf(22, { completed_by: 1, annotation_type: 2, annotation_status: "draft", parent_annotation: 21, result }),
    ],
  });
}

test("audio review: Draft saves a review with every segment filled", async ({ page }) => {
  const { writes } = await openAudioReview(page, ["spoken words"]);
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0]).toMatchObject({ path: "/annotation/22/", annotation_status: "draft" });
  expect(writes()[0].result.find((r) => r.type === "textarea").value.text).toEqual(["spoken words"]);
});

test("audio review: a segment with no text is still refused", async ({ page }) => {
  const { writes } = await openAudioReview(page, [""]);
  await button(page, "Draft").click();
  await expect(page.getByText("Please fill the annotations for every segment/region")).toBeVisible();
  await settle(page);
  expect(writes()).toEqual([]);
});

// OCR projects run on the vendored Label Studio build. A region's answers are all shown there, so auto-save stays on.
const region = (from_name, type, value) => ({
  id: "r1",
  from_name,
  to_name: "image_url",
  type,
  origin: "manual",
  image_rotation: 0,
  original_width: 200,
  original_height: 100,
  value: { x: 10, y: 10, width: 50, height: 30, rotation: 0, ...value },
});

for (const name of ["reviewer", "super checker"]) {
  const { own } = SCREENS[name];

  test(`${name}, OCR: auto-save and Draft keep the region's answers, and Skip sends none`, async ({ page }) => {
    await page.route("https://img.test/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"/>',
      })
    );
    const result = [
      region("annotation_bboxes", "rectangle", {}),
      region("annotation_labels", "labels", { labels: ["paragraph"] }),
      region("ocr_transcribed_json", "textarea", { text: ["first entry", "second entry"] }),
    ];
    const rows = SCREENS[name].rows(20).map((row) => ({ ...row, result }));
    const { screen, role, stage } = SCREENS[name];
    const { writes } = await openScreen(page, {
      screen,
      role,
      stage,
      type: "OCRTranscriptionEditing",
      rows,
      fixtures: { "POST /data/dataitems/get_data_items": { results: [{}] } },
    });
    await expect(autoSaveNotice(page)).toBeVisible();
    await expect(page.getByText(NOTICE)).toHaveCount(0);
    const text = (write) => write.result.find((r) => r.type === "textarea").value.text;
    await hideTab(page);
    await expect.poll(() => writes().length).toBe(1);
    await button(page, "Draft").click();
    await expect.poll(() => writes().length).toBe(2);
    for (const write of writes()) {
      expect(write.path).toBe(`/annotation/${20 + own}/`);
      expect(text(write)).toEqual(["first entry", "second entry"]);
    }
    await page.locator("button").filter({ hasText: /^\s*Skip\s*$/ }).first().click();
    await expect.poll(() => writes().length).toBe(3);
    expect(writes()[2]).not.toHaveProperty("result");
  });
}
