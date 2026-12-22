// What the form builder specs share: the signed-in person, the ready-made form, and a server that answers a preview the
// way the backend does (backend projects/schema_views.py): the form it generated and one record's data.
const { expect } = require("@playwright/test");
const { mockApi } = require("./mockApi");
const F = require("./customSchemaFixtures");
const keepDrop = require("../../src/ui/pages/container/AnnotationSchema/__fixtures__/presets/web_text_keep_drop.json");

const ME_BY_ROLE = (role) => ({
  id: 1,
  email: `role${role}@preview.shoonya.invalid`,
  username: `role${role}`,
  role,
  organization: { id: 2, title: "Main" },
});

const PRESETS = [{ id: "web_text_keep_drop", title: keepDrop.title, description: keepDrop.instructions, schema: keepDrop }];
const COLUMNS = [
  { key: "text", kinds: ["str"], samples: ["<View>a sample document</View>"], present_in: 20 },
  { key: "url", kinds: ["str"], samples: ["https://example.invalid/a/rather/long/address/that/does/not/break/anywhere/at/all"], present_in: 20 },
];

/** The server's form for a draft: the golden file of the preset, with the draft's title of question 1. */
function previewAnswer(body) {
  const title = body.schema.questions[0]?.title || "";
  const text = body.sample_fields?.text ?? "The first record of the dataset.";
  return {
    label_config: F.KEEP_DROP_GOLDEN_XML.split('value="Keep this document?"').join(`value="${title.replace(/["<>&]/g, "")}"`),
    task_data: { record_id: 1, language: "English", f_text: text, f_url: "https://example.invalid/page", f_language_score: "0.97" },
    problems: [],
  };
}

/**
 * Signs in as `role` and mocks what the builder asks for. `sent` lists the preview bodies. `preview(body)` gives
 * `{status, body}`; `fixtures` is added to mockApi's.
 */
async function mockBuilder(page, { role = 5, preview, fixtures } = {}) {
  const api = await mockApi(page, {
    fixtures: {
      "GET /users/account/me/fetch": ME_BY_ROLE(role),
      "GET /projects/schema/presets": PRESETS,
      "GET /data/instances/7/columns": COLUMNS,
      ...fixtures,
    },
  });
  const sent = [];
  await page.route("http://api.test/projects/schema/preview/", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON();
    sent.push(body);
    const answer = preview ? preview(body) : { status: 200, body: previewAnswer(body) };
    return route.fulfill({
      status: answer.status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(answer.body),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "role@preview.shoonya.invalid");
  });
  return { api, sent };
}

async function useKeepDrop(page) {
  await page.getByRole("button", { name: /^Ready-made form/ }).click();
  await page.getByRole("option", { name: keepDrop.title }).click();
  await expect(page.locator(".MuiPopover-root:not(.MuiModal-hidden)")).toHaveCount(0);
  await page.getByRole("button", { name: "Use this form" }).click();
}

// The signed-in mobile app bar is wider than 360 px today (K-112), so the page's own content is measured. What scrolls
// sideways inside its own box does not widen the page and is left out.
async function expectNoSideScroll(page) {
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const wide = await page.evaluate(
    (limit) =>
      [...document.querySelectorAll("main, main *")]
        .filter((el) => !el.parentElement.closest("[data-testid='ls-preview']"))
        .filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > limit + 0.5)
        .map((el) => `${el.tagName} ${el.textContent.slice(0, 40)}`),
    width
  );
  expect(wide).toEqual([]);
}

// On the phone project the app bar makes the page 401px wide (K-112), so the visual viewport is offset from the
// layout viewport and Playwright's own hit test misses. A real pointer at the control's place reaches it.
async function pressAt(page, locator) {
  // in the middle of the window: at the top it would be behind the shell's header
  await locator.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = await locator.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

module.exports = {
  keepDrop,
  ME_BY_ROLE,
  previewAnswer,
  mockBuilder,
  useKeepDrop,
  expectNoSideScroll,
  pressAt,
};
