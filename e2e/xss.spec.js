const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const { projectOf, taskOf, conversationData, PAYLOAD, reviewChain } = require("./support/lsfFixtures");
const { pwnedAnywhere, countAnywhere } = require("./support/frames");

// The stored-XSS fixes, proven in the real Label Studio screens WITHOUT a Content-Security-Policy (the
// plain `serve` host), so the fixes hold on their own and not only because a policy blocks the payload.
// Every payload sets window.__pwned if it runs.

const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

async function signIn(page, project) {
  await page.addInitScript((p) => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
    localStorage.setItem("projectData", JSON.stringify(p));
  }, project);
}

for (const [name, route] of [
  ["annotator", "/#/projects/1/task/5"],
  ["review", "/#/projects/1/review/5"],
  ["super checker", "/#/projects/1/SuperChecker/5"],
  ["all tasks", "/#/projects/1/Alltask/5"],
]) {
  test(`conversation data cannot inject elements into the ${name} screen`, async ({ page }) => {
    const bad = PAYLOAD;
    const project = projectOf("ConversationTranslation", { revision_loop_count: 3 });
    const data = conversationData(bad);
    data.domain = bad; // a metadata value
    data.speakers_json[0].name = bad; // a speaker name
    await mockApi(page, {
      fixtures: {
        "GET /projects/1": project,
        "GET /task/5": taskOf(data),
        "GET /task/5/annotations": reviewChain,
        "GET /task/5/predictions": [],
      },
    });
    await signIn(page, project);
    await page.goto(route);

    await expect(page.getByText("Source Conversation").first()).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1500); // an injected HyperText would have run by now
    // HyperText renders into iframe[srcdoc] documents: look in every frame, not only the top one.
    expect(await pwnedAnywhere(page)).toEqual([]);
    expect(await countAnywhere(page, "iframe[srcdoc]")).toBe(0);
    expect(await countAnywhere(page, "[onerror], [onload], img[src='x']")).toBe(0);
    // The payload is shown as text in the sentence, the speaker name and the metadata cell.
    expect(await page.getByText(PAYLOAD, { exact: false }).count()).toBeGreaterThanOrEqual(3);
  });
}

test("OCR metadata is shown as text and a javascript: image_url is never opened", async ({ page }) => {
  const project = projectOf("OCRTranscriptionEditing", { revision_loop_count: 3 });
  await mockApi(page, {
    fixtures: {
      "GET /projects/1": project,
      "GET /task/5": taskOf({ image_url: "https://img.test/p.png", ocr_prediction_json: [] }),
      "GET /task/5/annotations": reviewChain,
      "GET /task/5/predictions": [],
      "POST /data/dataitems/get_data_items": {
        results: [
          {
            image_url: "javascript:window.__pwned=1",
            metadata_json: null,
            note: "<img src=x onerror=window.__pwned=1>",
            "<b onmouseover=window.__pwned=1>key</b>": "v",
            nested: { deep: "<svg onload=window.__pwned=1>" },
          },
        ],
      },
    },
  });
  await page.route("https://img.test/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: ONE_PIXEL_PNG })
  );
  await page.addInitScript(() => {
    window.__opened = [];
    window.open = (...args) => {
      window.__opened.push(args);
      return null;
    };
  });
  await signIn(page, project);
  await page.goto("/#/projects/1/task/5");

  await expect(page.getByText("Parent MetaData")).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("<img src=x onerror=window.__pwned=1>")).toBeVisible();
  await expect(page.getByText("<svg onload=window.__pwned=1>")).toBeVisible();
  await page.getByRole("button", { name: "Show Parent Image" }).dispatchEvent("click");
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.__opened)).toEqual([]);
  expect(await pwnedAnywhere(page)).toEqual([]);
  expect(await countAnywhere(page, "[onerror], [onload], [onmouseover]")).toBe(0);
});

test("a normal http(s) image_url still opens in a new tab", async ({ page }) => {
  const project = projectOf("OCRTranscriptionEditing", { revision_loop_count: 3 });
  await mockApi(page, {
    fixtures: {
      "GET /projects/1": project,
      "GET /task/5": taskOf({ image_url: "https://img.test/p.png", ocr_prediction_json: [] }),
      "GET /task/5/annotations": reviewChain,
      "GET /task/5/predictions": [],
      "POST /data/dataitems/get_data_items": {
        results: [{ image_url: "https://img.test/parent.png", metadata_json: null }],
      },
    },
  });
  await page.route("https://img.test/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: ONE_PIXEL_PNG })
  );
  await page.addInitScript(() => {
    window.__opened = [];
    window.open = (...args) => {
      window.__opened.push(args);
      return null;
    };
  });
  await signIn(page, project);
  await page.goto("/#/projects/1/task/5");
  await expect(page.getByText("Parent MetaData")).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Show Parent Image" }).dispatchEvent("click");
  expect(await page.evaluate(() => window.__opened)).toEqual([
    ["https://img.test/parent.png", "_blank", "noopener,noreferrer"],
  ]);
});
