// The super check screens opened by their address, with nothing left in localStorage.projectData by a task list: the
// revision limit is the project's own, not whatever project's list was last visited.
const { test, expect } = require("@playwright/test");
const { openScreen, button, annotationOf, audited } = require("./support/annotationScreen");
const { mockApi } = require("./support/mockApi");
const { projectOf, taskOf, reviewChain, ME } = require("./support/lsfFixtures");

const rows = () => [
  annotationOf(21, { completed_by: 2, result: audited() }),
  annotationOf(22, { completed_by: 3, annotation_type: 2, annotation_status: "accepted", parent_annotation: 21, result: audited() }),
  annotationOf(23, { completed_by: 1, annotation_type: 3, annotation_status: "draft", parent_annotation: 22, result: audited() }),
];

const open = (page, more = {}, used = 0) =>
  openScreen(page, {
    screen: "SuperChecker",
    role: 3,
    stage: 3,
    rows: rows(),
    task: { revision_loop_count: { super_check_count: used } },
    ...more,
  });

const pageErrors = (page) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
};

// openScreen waits for Label Studio, which a crashed screen never draws.
test("the screen opens with no stored project, and says how often the task may be rejected", async ({ page }) => {
  const errors = pageErrors(page);
  await open(page, { stored: false });
  await expect(page.getByText("This task can be rejected 3 more times.")).toBeVisible();
  await expect(button(page, "Reject")).toBeEnabled();
  expect(errors).toEqual([]);
});

test("with no stored project, a task at its limit cannot be rejected", async ({ page }) => {
  await open(page, { stored: false }, 3);
  await expect(page.getByText("limit has been reached")).toBeVisible();
  await expect(button(page, "Reject")).toBeDisabled();
});

test("the limit left in storage by another project's list is not used", async ({ page }) => {
  await open(page, { stored: { id: 2, revision_loop_count: 0 } });
  await expect(page.getByText("This task can be rejected 3 more times.")).toBeVisible();
  await expect(button(page, "Reject")).toBeEnabled();
});

test("the audio screen opens with no stored project too", async ({ page }) => {
  const errors = pageErrors(page);
  await mockApi(page, {
    fixtures: {
      "GET /projects/1": projectOf("AudioTranscriptionEditing", { revision_loop_count: 3 }),
      "GET /task/5": taskOf(
        { audio_url: "https://img.test/a.mp3", speakers_json: [{ speaker_id: 0, name: "A" }] },
        { revision_loop_count: { super_check_count: 1 } }
      ),
      "GET /task/5/annotations": reviewChain,
      "GET /task/5/predictions": [],
      "GET /users/account/me/fetch": { ...ME, role: 3 },
    },
  });
  await page.route("https://img.test/**", (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
  });
  await page.goto("/#/projects/1/SuperCheckerAudioTranscriptionLandingPage/5");
  await expect(page.getByText("This task can be rejected 2 more times.")).toBeVisible();
  // the audio itself is not served here, so the player's fetch fails: only the crash is looked for
  expect(errors.filter((message) => message.includes("revision_loop_count"))).toEqual([]);
});
