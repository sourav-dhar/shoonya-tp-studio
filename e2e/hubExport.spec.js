const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { mockApi } = require("./support/mockApi");
const { pwnedAnywhere } = require("./support/frames");

// Export to Hugging Face (pipeline cards P5-4a and P5-4b): the questions before a build, the build's states, what it
// reports, the private copy, the exclusion list, sending to a private repository and publishing, on the production
// build with recorded answers, on the desktop and the 360 px phone. Nothing reaches Hugging Face.

const ME = (role) => ({
  id: 1,
  email: `role${role}@preview.shoonya.invalid`,
  username: `role${role}`,
  role,
  organization: { id: 2, title: "Main" },
});
const PROJECT = {
  id: 9,
  title: "Keep or drop",
  project_type: "CustomAnnotation",
  project_stage: 1,
  project_mode: "Annotation",
  sampling_mode: "f",
  organization_id: 2,
  is_archived: false,
  datasets: [{ instance_id: 7, instance_name: "Kokborok web text" }],
  annotators: [],
  annotation_reviewers: [],
  review_supercheckers: [],
};
const STATEMENT =
  "The people whose answers are in this export agreed to it, and everyone who said no is on the exclusion list.";
const PAYLOAD = "<img src=x onerror=window.__pwned=1> <script>window.__pwned=1</script> [x](javascript:window.__pwned=1)";
const LONG = "Kokborok".repeat(30);
const STALE = "Someone was added to the exclusion list after this export was built: build it again.";

const LICENSING = {
  choices: ["cc-by-nc-4.0"],
  default: "cc-by-nc-4.0",
  visibility: ["private", "gated"],
  community_written: true,
  reasons: ["Texts written by the community go out gated at most, under CC-BY-NC-4.0, until the contributors agree to more."],
  covers: "This licence covers the labels and the written answers only. It gives no rights over the source texts.",
};
const OPTIONS = {
  project_id: 9,
  fields: [{ name: "text", title: "Sentence" }, { name: "note", title: "Collector's note" }],
  finished_tasks: 42,
  excluded_people: 0,
  own_texts: 0,
  sources: [{ repo_id: `HuggingFaceFW/${LONG}`, license: "odc-by", records: 42 }],
  licensing: LICENSING,
  namespaces: ["tripura-data"],
  repositories: [],
  consent: { statement_version: 1, statement: STATEMENT },
};
const job = (over) => ({
  id: 5,
  state: "queued",
  project_id: 9,
  repo_id: "tripura-data/keep-or-drop",
  options: {},
  consent: { statement_version: 1, statement: STATEMENT, confirmed_by: "Asha Debbarma", confirmed_at: "2026-12-23T08:00:00Z" },
  created_by: 1,
  created_at: "2026-12-23T08:00:00Z",
  finished_at: null,
  error_message: "",
  files_until: null,
  report: null,
  manifest: null,
  changes_since_published: null,
  stale: [],
  has_private_copy: false,
  ...over,
});
const BUILT = job({
  state: "built",
  finished_at: "2026-12-23T08:01:00Z",
  files_until: "2099-01-01T00:00:00Z",
  has_private_copy: true,
  manifest: { contact_removal: { on: true, cannot_catch: ["a person's name, a postal address"] }, credits: ["Asha Debbarma"] },
  report: {
    rows: 40,
    left_out: { without_final_answer: 3, withdrawn: 1, without_record: 0, excluded: 2, restricted_source: 0 },
    contacts: { email: 2, phone: 1 },
    marks_dropped: 1,
    corrections_dropped: 0,
    warnings: ["1 marks were left out: their text changed after the task was made."],
    form_text: [
      { where: "title", text: "Keep or drop" },
      { where: "instructions", text: `${PAYLOAD}\n${LONG}` },
      { where: "questions.keep.options.keep.label", text: "রাখুন" },
    ],
    left_out_fields: ["note"],
    licensing: { ...LICENSING, license: "cc-by-nc-4.0" },
  },
});
const MEMBERS = [{ id: 22, username: "mina", email: "mina@preview.shoonya.invalid", first_name: "Mina", last_name: "Reang", role: 1 }];

/** The project's Advanced tab with the hub routes answered. `builds` are the states of the job, one per question. */
async function open(page, { role = 5, options = OPTIONS, listed = [], builds = [job({ state: "building" }), BUILT], refuse } = {}) {
  await mockApi(page, {
    fixtures: {
      "GET /users/account/me/fetch": ME(role),
      "GET /projects/9": PROJECT,
      "GET /organizations/2/users": MEMBERS,
    },
  });
  const sent = [];
  let excluded = [];
  const answer = (route, status, body, headers) =>
    route.fulfill({
      status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*", ...headers },
      body: status === 204 ? "" : JSON.stringify(body),
    });
  await page.route("http://api.test/hub/**", (route) => {
    const request = route.request();
    const method = request.method();
    const { pathname } = new URL(request.url());
    if (method === "OPTIONS") return route.fallback();
    if (method !== "GET") sent.push({ method, path: pathname, body: request.postDataJSON() });
    if (pathname === "/hub/exports/options/") return answer(route, 200, options);
    if (pathname === "/hub/exports/") {
      if (method === "POST") return refuse ? answer(route, refuse.status, refuse.body) : answer(route, 201, job({}));
      return answer(route, 200, { count: listed.length, next: null, results: listed });
    }
    if (pathname === "/hub/exports/5/private_copy/") {
      return route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*", "content-type": "application/gzip" },
        body: "gz",
      });
    }
    if (pathname === "/hub/exports/5/") {
      const state = builds.length > 1 ? builds.shift() : builds[0];
      return answer(route, 200, excluded.length && state.state === "built" ? { ...state, stale: [STALE] } : state);
    }
    if (pathname === "/hub/exclusions/") {
      if (method === "POST") {
        excluded = [
          {
            id: 3,
            organization_id: 2,
            user: { id: 22, name: "Mina Reang", email: "mina@preview.shoonya.invalid" },
            reason: "",
            created_at: "2026-12-23T08:05:00Z",
          },
        ];
        return answer(route, 201, excluded[0]);
      }
      return answer(route, 200, { count: excluded.length, next: null, results: excluded });
    }
    excluded = [];
    return answer(route, 204);
  });
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "role@preview.shoonya.invalid");
  });
  await page.goto("/#/projects/9/projectsetting");
  await press(page, page.getByRole("tab", { name: "Advanced" }));
  return { sent };
}

// Keyboard, not the mouse: on the phone the app bar makes the page wider than 360 px (K-112) and a click's hit test
// misses.
async function press(page, locator) {
  await locator.focus();
  await page.keyboard.press("Enter");
}

const window_ = (page) => page.getByRole("dialog", { name: "Export to Hugging Face" });

/** Nothing in the window reaches past the screen's edge (what a scroll box holds may be wider than the box). */
async function expectNoSideScroll(page, dialog = window_(page)) {
  const wide = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    return [...document.querySelectorAll('[role="dialog"], [role="dialog"] *')]
      .filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > limit + 0.5)
      .map((el) => `${el.tagName} ${el.className} ${el.textContent.slice(0, 40)}`);
  });
  expect(wide).toEqual([]);
  const scroll = await dialog
    .locator(".MuiDialogContent-root")
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(scroll).toBeLessThanOrEqual(0);
}

const analyze = async (page) => {
  // not while the window is still fading in: axe would measure the blend with what is behind it
  // the last one: the confirmation before publishing opens over the window
  await expect(page.locator(".MuiDialog-container").last()).toHaveCSS("opacity", "1");
  return (await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa"]).analyze()).violations;
};

/** Tabs forward until `target` has the focus: the order of the window, without a mouse. */
async function tabTo(page, target) {
  for (let presses = 0; presses < 60; presses += 1) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("the keyboard does not reach the control");
}

/** A shot of the window for the pull request, when asked for (SHOTS=<folder>). */
const shot = async (page, name) => {
  if (process.env.SHOTS) {
    await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` });
  }
};

test("an owner confirms, builds, reads what would go out and takes the private copy, with the keyboard", async ({ page }) => {
  const { sent } = await open(page);
  await press(page, page.getByRole("button", { name: "Export to Hugging Face" }));
  const dialog = window_(page);
  const name = dialog.getByRole("textbox", { name: /^Repository name/ });
  await expect(name).toBeVisible();
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
  await shot(page, "1-new-export");

  await tabTo(page, name);
  await page.keyboard.type("keep-or-drop");
  await tabTo(page, dialog.getByRole("checkbox", { name: STATEMENT }));
  await page.keyboard.press("Space");
  await tabTo(page, dialog.getByRole("button", { name: "Build the export" }));
  await shot(page, "2-consent");
  await page.keyboard.press("Enter");

  await expect(dialog.getByRole("tab", { name: /^Exports/ })).toHaveAttribute("aria-selected", "true");
  await expect(dialog.getByRole("region", { name: "Words from your form that go out" })).toBeVisible({ timeout: 15000 });
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toEqual({
    project_id: 9,
    repo_name: "keep-or-drop",
    namespace: "tripura-data",
    consent: { confirmed: true, statement_version: 1 },
    options: {
      annotator_codes: false,
      remove_contacts: true,
      leave_out_guidance: false,
      community_texts: false,
      leave_out_fields: [],
      credit_names: [],
      license: "cc-by-nc-4.0",
    },
  });
  await expect(dialog.getByText(PAYLOAD)).toBeVisible();
  await expect(dialog.getByRole("button", { name: /publish/i })).toHaveCount(0);
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
  await shot(page, "3-review-top");
  await dialog.getByRole("region", { name: "Words from your form that go out" }).scrollIntoViewIfNeeded();
  await shot(page, "4-review-words");
  await dialog.getByRole("region", { name: "Licence and visibility" }).scrollIntoViewIfNeeded();
  await shot(page, "5-review-licence");

  const copy = dialog.getByRole("button", { name: "Download the private copy" });
  const download = page.waitForEvent("download");
  await press(page, copy);
  expect((await download).suggestedFilename()).toBe("export-5-private.jsonl.gz");
  await shot(page, "6-private-copy");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export to Hugging Face" })).toBeFocused();
  expect(await pwnedAnywhere(page)).toEqual([]);
});

test("the exclusion list: add, the open export goes out of date, take off again", async ({ page }) => {
  const { sent } = await open(page, { listed: [job({ state: "built" })], builds: [BUILT] });
  await press(page, page.getByRole("button", { name: "Export to Hugging Face" }));
  const dialog = window_(page);
  await expect(dialog.getByRole("region", { name: "Consent" })).toBeVisible();
  await press(page, dialog.getByRole("tab", { name: "Left-out people" }));

  const person = dialog.getByRole("combobox", { name: "Person" });
  await person.focus();
  await page.keyboard.type("Mina");
  await expect(page.getByRole("option", { name: /Mina Reang/ })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await press(page, dialog.getByRole("button", { name: "Add to the list" }));
  await expect(dialog.getByText("Mina Reang was added to the list.")).toBeVisible();
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
  await shot(page, "7-left-out");

  await press(page, dialog.getByRole("button", { name: "Remove Mina Reang" }));
  const ask = page.getByRole("dialog", { name: /Take Mina Reang off the list/ });
  await expect(ask.getByText(/can reveal who it was/)).toBeVisible();
  await expect(ask.getByRole("button", { name: "Keep on the list" })).toBeFocused();
  await shot(page, "8-take-off");
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);

  // each tab starts at its top, wherever the one before was scrolled to
  const content = dialog.locator(".MuiDialogContent-root");
  await content.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  expect(await content.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await press(page, dialog.getByRole("tab", { name: /^Exports/ }));
  await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(dialog.getByText("This export may no longer go out")).toBeVisible();
  await shot(page, "9-out-of-date");

  await press(page, dialog.getByRole("tab", { name: "Left-out people" }));
  await press(page, dialog.getByRole("button", { name: "Remove Mina Reang" }));
  await press(page, page.getByRole("button", { name: "Take off the list" }));
  await expect(dialog.getByText("Nobody is on the list.")).toBeVisible();
  expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([
    "POST /hub/exclusions/",
    "DELETE /hub/exclusions/3/",
  ]);
});

test("a failed build and an expired one say so", async ({ page }) => {
  const failed = job({ id: 4, state: "failed", repo_id: "tripura-data/first-try", error_message: "No finished task with a final answer to export." });
  await open(page, { listed: [job({ state: "built", files_until: "2020-01-01T00:00:00Z" }), failed], builds: [{ ...BUILT, files_until: "2020-01-01T00:00:00Z" }] });
  await page.route("http://api.test/hub/exports/4/", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(failed) })
  );
  await press(page, page.getByRole("button", { name: "Export to Hugging Face" }));
  const dialog = window_(page);
  await expect(dialog.getByText(/The built files expired on/)).toBeVisible();
  expect(await analyze(page)).toEqual([]);
  await shot(page, "10-expired");
  await press(page, dialog.getByRole("button", { name: /first-try/ }));
  await expect(dialog.getByRole("alert")).toContainText("No finished task with a final answer to export.");
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
  await shot(page, "11-failed");
});

test("a server without a namespace says that export is not switched on", async ({ page }) => {
  await open(page, { options: { ...OPTIONS, namespaces: [] } });
  await press(page, page.getByRole("button", { name: "Export to Hugging Face" }));
  await expect(window_(page).getByText("Export to Hugging Face is not switched on")).toBeVisible();
  await expect(window_(page).getByRole("button", { name: "Build the export" })).toHaveCount(0);
  await shot(page, "12-not-switched-on");
});

test("the server's refusal of a build is shown", async ({ page }) => {
  await open(page, { refuse: { status: 503, body: { message: "The export could not be started. Try again later." } } });
  await press(page, page.getByRole("button", { name: "Export to Hugging Face" }));
  const dialog = window_(page);
  await dialog.getByRole("textbox", { name: /^Repository name/ }).fill("keep-or-drop");
  await dialog.getByRole("checkbox", { name: STATEMENT }).focus();
  await page.keyboard.press("Space");
  await press(page, dialog.getByRole("button", { name: "Build the export" }));
  await expect(dialog.getByRole("alert")).toContainText("The export could not be started. Try again later.");
});

test("an Admin reads the exports and cannot build one", async ({ page }) => {
  await open(page, { role: 6, listed: [job({ state: "built" })], builds: [BUILT] });
  await press(page, page.getByRole("button", { name: "Export to Hugging Face" }));
  const dialog = window_(page);
  await expect(dialog.getByRole("region", { name: "Consent" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Download the private copy" })).toHaveCount(0);
  await press(page, dialog.getByRole("tab", { name: "New export" }));
  await expect(dialog.getByText(/Only the organisation's owner can build an export/)).toBeVisible();
});

// ---- sending and publishing (P5-4b) ----

const PUBLISH_STATEMENT = {
  text_version: 1,
  text:
    "I have read the dataset card and the report of what was removed as personal data. The people whose answers are " +
    "in this version agreed to it being shared this way, and I have the right to publish it under this licence. What " +
    "others have downloaded cannot be taken back.",
};
const publishBlock = (over) => ({
  statement: PUBLISH_STATEMENT,
  license: "cc-by-nc-4.0",
  visibility_choices: ["gated"],
  blockers: [],
  ...over,
});
const READY = {
  ...BUILT,
  repository_visibility: "private",
  publications: [],
  scrub_acknowledged: false,
  publish: publishBlock(),
};
const SENT = {
  ...READY,
  state: "pushed",
  version: 1,
  tag: "shoonya-export-1",
  commit_sha: "0123456789abcdef0123456789abcdef01234567",
  pushed_at: "2026-12-23T09:00:00Z",
  files_until: null,
};
const PUBLICATION = {
  id: 1,
  visibility: "gated",
  license: "cc-by-nc-4.0",
  state: "pending",
  requested_by: "Asha Debbarma",
  requested_at: "2026-12-23T09:10:00Z",
  finished_at: null,
  error_message: "",
  may_be_public: false,
};

/** The open export goes through `server.job`; `answers.push` and `answers.publish` change it. */
async function openSent(page, start, answers = {}, over = {}) {
  const server = { job: start };
  const opened = await open(page, { listed: [start], builds: [start], ...over });
  await page.route("http://api.test/hub/exports/5/**", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fallback();
    const url = new URL(request.url());
    const step = url.pathname.split("/")[4] || "";
    let status = 200;
    let body = server.job;
    if (request.method() === "POST") {
      opened.sent.push({ method: "POST", path: url.pathname, body: request.postDataJSON() });
      [status, body] = answers[step](server);
    } else if (url.searchParams.get("acknowledge_scrub") === "1") {
      opened.sent.push({ method: "SEEN", path: url.pathname });
      server.job = { ...server.job, scrub_acknowledged: true };
      body = server.job;
    }
    return route.fulfill({
      status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(body),
    });
  });
  await press(page, page.getByRole("button", { name: "Export to Hugging Face" }));
  await expect(window_(page).getByRole("region", { name: "Consent" })).toBeVisible();
  return { ...opened, server };
}

const who = (page) => window_(page).getByRole("region", { name: "Who can see the repository" });

test("an owner sends a built export and publishes it, with the keyboard", async ({ page }) => {
  await page.addInitScript(() => {
    window.__opened = [];
    window.open = (...args) => window.__opened.push(args);
  });
  const { sent, server } = await openSent(page, READY, {
    push: (server_) => {
      server_.job = SENT;
      return [202, { ...READY, state: "pushing", version: 1 }];
    },
    publish: (server_) => {
      server_.job = { ...SENT, publications: [PUBLICATION] };
      return [202, server_.job];
    },
  });
  const dialog = window_(page);
  const send = dialog.getByRole("button", { name: "Send to a private repository" });
  await send.scrollIntoViewIfNeeded();
  await shot(page, "13-send");
  expect(await analyze(page)).toEqual([]);
  await press(page, send);
  await expect(who(page).getByText("shoonya-export-1")).toBeVisible({ timeout: 15000 });
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
  await who(page).scrollIntoViewIfNeeded();
  await shot(page, "14-sent");

  await press(page, who(page).getByRole("button", { name: "Open on Hugging Face" }));
  expect(await page.evaluate(() => window.__opened)).toEqual([
    ["https://huggingface.co/datasets/tripura-data/keep-or-drop", "_blank", "noopener,noreferrer"],
  ]);

  await press(page, who(page).getByRole("button", { name: "Publish…" }));
  const ask = page.getByRole("dialog", { name: "Publish tripura-data/keep-or-drop" });
  await expect(ask.getByRole("alert")).toContainText("There is no unpublish here");
  await expect(ask.getByRole("radio", { name: /^Gated/ })).toBeChecked();
  await expectNoSideScroll(page, ask);
  expect(await analyze(page)).toEqual([]);
  await shot(page, "15-publish-top");

  const confirm = ask.getByRole("button", { name: "Publish as gated" });
  await expect(confirm).toHaveAttribute("aria-disabled", "true");
  await tabTo(page, ask.getByRole("checkbox", { name: /looked at what was removed/ }));
  await page.keyboard.press("Space");
  await tabTo(page, ask.getByRole("checkbox", { name: PUBLISH_STATEMENT.text }));
  await page.keyboard.press("Space");
  await tabTo(page, ask.getByRole("textbox", { name: /^Type the repository name/ }));
  await page.keyboard.type("tripura-data/keep-or-drop");
  await expect(confirm).not.toHaveAttribute("aria-disabled", "true");
  await shot(page, "16-publish-confirm");
  // Enter on a choice or a tick box must not publish: only the button does
  for (const control of [
    ask.getByRole("radio", { name: /^Gated/ }),
    ask.getByRole("checkbox", { name: PUBLISH_STATEMENT.text }),
    ask.getByRole("textbox", { name: /^Type the repository name/ }),
  ]) {
    await control.focus();
    await page.keyboard.press("Enter");
  }
  expect(sent.map((call) => call.method)).toEqual(["POST"]);
  await press(page, confirm);

  await expect(ask).toHaveCount(0);
  await expect(who(page).getByText(/It cannot be cancelled/)).toBeVisible();
  expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([
    "POST /hub/exports/5/push/",
    "SEEN /hub/exports/5/",
    "POST /hub/exports/5/publish/",
  ]);
  expect(sent[0].body).toEqual({});
  expect(sent[2].body).toEqual({
    confirm_repo_id: "tripura-data/keep-or-drop",
    visibility: "gated",
    license: "cc-by-nc-4.0",
    attestation: PUBLISH_STATEMENT,
  });
  await who(page).scrollIntoViewIfNeeded();
  await shot(page, "17-publishing");

  server.job = {
    ...SENT,
    repository_visibility: "gated",
    publications: [{ ...PUBLICATION, state: "done", finished_at: "2026-12-23T09:12:00Z" }],
  };
  await expect(who(page).getByText("Gated", { exact: true })).toBeVisible({ timeout: 20000 });
  const history = dialog.getByRole("region", { name: "History of this repository" });
  await expect(history.getByText(/Made gated under cc-by-nc-4.0/)).toBeVisible();
  await history.scrollIntoViewIfNeeded();
  await shot(page, "18-history");
  expect(await analyze(page)).toEqual([]);
  await expectNoSideScroll(page);
  expect(await pwnedAnywhere(page)).toEqual([]);
});

test("a repository that may be public, a blocker about the history and an unknown outcome are said", async ({ page }) => {
  const history =
    "The history of this repository holds what this version does not: 1 row(s) that are not in this one as they are. " +
    "Hugging Face keeps every earlier version, and publishing would publish them too. Build again into a new " +
    "repository name and publish that one.";
  const failed = {
    ...PUBLICATION,
    state: "failed",
    may_be_public: true,
    error_message: "Hugging Face did not change the visibility of the repository.",
  };
  const { server } = await openSent(
    page,
    { ...SENT, repository_visibility: "unknown", publications: [failed], publish: publishBlock({ blockers: [history] }) },
    {
      publish: (server_) => {
        server_.job = { ...SENT, publications: [{ ...failed, may_be_public: false }] };
        return [503, { message: "The publication could not be started. Try again later." }];
      },
    }
  );
  await expect(window_(page).getByText("This repository may be public")).toBeVisible();
  await expect(who(page).getByText(history)).toBeVisible();
  await expectNoSideScroll(page);
  expect(await analyze(page)).toEqual([]);
  await shot(page, "19-may-be-public");
  await press(page, who(page).getByRole("button", { name: "Build under a new name" }));
  await expect(window_(page).getByRole("tab", { name: "New export" })).toHaveAttribute("aria-selected", "true");
  const name = window_(page).getByRole("textbox", { name: /^Repository name/ });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");

  server.job = SENT;
  await page.keyboard.press("Escape");
  await press(page, page.getByRole("button", { name: "Export to Hugging Face" }));
  await press(page, who(page).getByRole("button", { name: "Publish…" }));
  const ask = page.getByRole("dialog", { name: "Publish tripura-data/keep-or-drop" });
  await ask.getByRole("checkbox", { name: /looked at what was removed/ }).focus();
  await page.keyboard.press("Space");
  await ask.getByRole("checkbox", { name: PUBLISH_STATEMENT.text }).focus();
  await page.keyboard.press("Space");
  await ask.getByRole("textbox", { name: /^Type the repository name/ }).fill("tripura-data/keep-or-drop");
  await press(page, ask.getByRole("button", { name: "Publish as gated" }));
  await expect(who(page).getByText("It is not known whether this will be published")).toBeVisible();
  await expect(who(page).getByText("The last publication is recorded as failed")).toBeVisible();
  await who(page).scrollIntoViewIfNeeded();
  await shot(page, "20-unknown-outcome");
  expect(await analyze(page)).toEqual([]);
});
