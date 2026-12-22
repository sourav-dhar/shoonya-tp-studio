const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const { projectOf, taskOf, conversationData, PAYLOAD, reviewChain } = require("./support/lsfFixtures");
const { pwnedAnywhere, violationsAnywhere, countAnywhere } = require("./support/frames");

// Every screen below runs against the PRODUCTION build served with the Content-Security-Policy the host
// will enforce (e2e/support/csp.js: script-src 'self', no unsafe-inline, no unsafe-eval). A violation, in any
// of the three ways the browser reports one (the securitypolicyviolation event, a console CSP error, an
// uncaught EvalError), fails the test, and so does any uncaught page error: a screen that dies on a blocked
// call would otherwise look like a screen that was merely empty.

const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

async function watchCsp(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push(
        `event: ${event.effectiveDirective} blocked ${event.blockedURI || "inline"} at ${event.sourceFile || ""}:${event.lineNumber || 0}`
      );
    });
  });
  const problems = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to /i.test(message.text())) {
      problems.push(`console: ${message.text().slice(0, 300)}`);
    }
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${String(error).slice(0, 300)}`));
  return {
    async problems() {
      // Let late work (iframes, timers, lazy chunks) finish before reading, then read every frame: Label Studio
      // renders HyperText into srcdoc iframes, which have their own document and their own event stream.
      await page.waitForTimeout(1500);
      return [...problems, ...(await violationsAnywhere(page))];
    },
  };
}

async function signIn(page, extra = {}) {
  await page.addInitScript((storage) => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
  }, extra);
}

const PROJECT_ROW = {
  id: 1,
  title: "Fixture project",
  project_type: "ConversationTranslation",
  project_mode: "Annotation",
  project_stage: 1,
  tgt_language: "bn",
  workspace_id: 1,
  is_archived: false,
  is_published: true,
};

// The transliteration library asks AI4Bharat for its language list (K-122). No request of this file may reach the
// live service: what gets past the spec's own answers is caught here, aborted, and fails the test.
const XLIT = "https://xlit-api.ai4bharat.org";
let reachedXlit;
let answeredXlit;

test.beforeEach(async ({ page }) => {
  reachedXlit = [];
  answeredXlit = 0;
  await page.context().route(`${XLIT}/**`, (route) => {
    reachedXlit.push(route.request().url());
    return route.abort();
  });
  // The answer: an empty language list. The policy still applies (the browser checks connect-src before a request
  // can be intercepted), so a policy without this origin fails the screen as before.
  await page.route(`${XLIT}/**`, (route) => {
    answeredXlit += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: "[]",
    });
  });
});

test.afterEach(() => {
  expect(reachedXlit, "requests that would have left for the live transliteration service").toEqual([]);
});

// ---- controls: the harness must be able to see a violation ------------------------------------------------

test.describe("controls", () => {
  test("the policy blocks inline script and eval, and the watcher reports both", async ({ page, request }) => {
    const response = await request.get("/");
    const policy = response.headers()["content-security-policy"];
    const scriptSrc = policy.split(";").map((d) => d.trim()).filter((d) => d.startsWith("script-src"));
    expect(scriptSrc).toEqual(["script-src 'self'"]);

    await mockApi(page);
    const csp = await watchCsp(page);
    await page.goto("/#/");
    // page.evaluate runs through the DevTools protocol, which is exempt from the page's CSP, so the controls
    // run as page scripts: an inline one (must be blocked) and a same-origin file that calls eval (the file
    // is allowed by script-src 'self', the eval inside it must not be).
    await page.route("**/__control.js", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/javascript",
        body: 'try { eval("1 + 1"); window.__evalError = null; } catch (e) { window.__evalError = e.name; } window.__fileRan = true;',
      })
    );
    await page.evaluate(() => {
      const inline = document.createElement("script");
      inline.textContent = "window.__inlineRan = true";
      document.body.appendChild(inline);
      const file = document.createElement("script");
      file.src = "/__control.js";
      document.body.appendChild(file);
    });
    await page.waitForFunction(() => window.__fileRan === true);
    const outcome = await page.evaluate(() => ({ inlineRan: !!window.__inlineRan, evalError: window.__evalError }));
    expect(outcome).toEqual({ inlineRan: false, evalError: "EvalError" });
    const seen = await csp.problems();
    expect(seen.some((line) => /script-src/.test(line) && /inline/.test(line))).toBe(true);
    expect(seen.some((line) => /script-src blocked eval/.test(line))).toBe(true);
  });
});

// ---- public pages ----------------------------------------------------------------------------------------

test.describe("public pages", () => {
  test("landing, the login dialog and a login", async ({ page }) => {
    await mockApi(page, { login: "ok" });
    const csp = await watchCsp(page);

    await page.goto("/#/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Every language of Tripura");
    await page.getByRole("button", { name: "Log in" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Email").fill("test@example.com");
    await dialog.getByLabel("Password", { exact: true }).fill("pw");
    await dialog.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL(/#\/projects/);

    expect(await csp.problems()).toEqual([]);
  });

  test("a failed login shows its message", async ({ page }) => {
    await mockApi(page, { login: "fail" });
    const csp = await watchCsp(page);
    await page.goto("/#/");
    await page.getByRole("button", { name: "Log in" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Email").fill("test@example.com");
    await dialog.getByLabel("Password", { exact: true }).fill("wrong");
    await dialog.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("Invalid credentials")).toBeVisible();
    expect(await csp.problems()).toEqual([]);
  });

  for (const [name, route, heading] of [
    ["forgot password", "/#/forgot-password", /password/i],
    ["confirm new password", "/#/forget-password/confirm/abc/def", /password/i],
    ["sign up from an invite", "/#/invite/abcdef", /./],
  ]) {
    test(`the ${name} page`, async ({ page }) => {
      await mockApi(page);
      const csp = await watchCsp(page);
      await page.goto(route);
      await expect(page.getByRole("heading").first()).toContainText(heading);
      expect(await csp.problems()).toEqual([]);
    });
  }
});

// ---- signed-in screens that are not Label Studio ----------------------------------------------------------

test.describe("signed-in pages", () => {
  test("project list and a project page", async ({ page }) => {
    await mockApi(page, {
      fixtures: {
        "GET /projects/projects_list/optimized": [PROJECT_ROW],
        "GET /projects/user-projects": { count: 1, results: [PROJECT_ROW] },
        "GET /projects/1": projectOf("ConversationTranslation"),
      },
    });
    const csp = await watchCsp(page);
    await signIn(page);

    await page.goto("/#/projects");
    await expect(page.getByText("Fixture project").first()).toBeVisible();

    await page.goto("/#/projects/1");
    await expect(page.getByText("Fixture project").first()).toBeVisible();
    expect(await csp.problems()).toEqual([]);
  });

  for (const route of [
    "/#/projects/1/projectsetting",
    "/#/progress/1",
    "/#/workspaces",
    "/#/workspaces/1",
    "/#/my-organization/1",
    "/#/datasets",
    "/#/datasets/1",
    "/#/datasets/create-dataset-and-project",
    "/#/datasets/automate",
    "/#/analytics",
    "/#/profile/1",
    "/#/edit-profile",
    "/#/Change-Password",
    "/#/transliteration/",
    "/#/admin",
    "/#/annotation-schema/new?dataset=1",
    "/#/no-such-page",
  ]) {
    test(`${route} loads`, async ({ page }) => {
      await mockApi(page, { fixtures: { "GET /projects/1": projectOf("ConversationTranslation") } });
      const csp = await watchCsp(page);
      await signIn(page);
      await page.goto(route);
      await expect(page.locator("header, nav, [role=banner], .MuiAppBar-root").first()).toBeVisible();
      // The page itself must be the one the CSP is proven for, not a "Not available" or "not found" page.
      if (route === "/#/no-such-page") {
        await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
      } else {
        await expect(page.getByRole("heading", { name: "Not available for your role" })).toHaveCount(0);
      }
      await page.waitForTimeout(1200);
      expect(await csp.problems()).toEqual([]);
      // The transliteration screen asks for the language list and the spec answered it: the guard above is not idle.
      if (route === "/#/transliteration/") expect(answeredXlit).toBeGreaterThan(0);
    });
  }

  test("the OCR table screen and the audio transcription screen", async ({ page }) => {
    await mockApi(page, {
      fixtures: {
        "GET /projects/1": projectOf("OCRTranscriptionEditing"),
        "GET /task/5": taskOf({ image_url: "https://img.test/p.png" }),
        "GET /task/5/annotations": [],
      },
    });
    await page.route("https://img.test/**", (route) =>
      route.fulfill({ status: 200, contentType: "image/png", body: ONE_PIXEL_PNG })
    );
    const csp = await watchCsp(page);
    await signIn(page);
    await page.goto("/#/projects/1/OCRTable/5");
    await page.waitForTimeout(1500);
    await page.goto("/#/projects/1/AudioTranscriptionLandingPage/5");
    await page.waitForTimeout(1500);
    expect(await csp.problems()).toEqual([]);
  });
});

// ---- Label Studio task screens ----------------------------------------------------------------------------

// The review's payload in a sentence, in a speaker name and in a metadata value (three different places the
// generators interpolate).
function hostileConversation() {
  const data = conversationData(PAYLOAD);
  data.speakers_json[0].name = PAYLOAD;
  data.domain = PAYLOAD;
  return data;
}

const SCREENS = [
  ["annotator", "/#/projects/1/task/5"],
  ["review", "/#/projects/1/review/5"],
  ["all tasks", "/#/projects/1/Alltask/5"],
  ["super checker", "/#/projects/1/SuperChecker/5"],
];

test.describe("Label Studio 1.4.0 (npm build): conversation projects with hostile task data", () => {
  for (const [name, route] of SCREENS) {
    test(`${name} screen`, async ({ page }) => {
      const project = projectOf("ConversationTranslation", { revision_loop_count: 3 });
      await mockApi(page, {
        fixtures: {
          "GET /projects/1": project,
          "GET /task/5": taskOf(hostileConversation()),
          "GET /task/5/annotations": reviewChain,
          "GET /task/5/predictions": [],
        },
      });
      const csp = await watchCsp(page);
      await signIn(page, { projectData: JSON.stringify(project) });
      await page.goto(route);

      // Label Studio rendered the generated config, and the payload is just text on the page: in the sentence,
      // the speaker name and a metadata value alike.
      await expect(page.getByText("Source Conversation").first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(PAYLOAD, { exact: false }).first()).toBeVisible();
      expect(await page.getByText(PAYLOAD, { exact: false }).count()).toBeGreaterThanOrEqual(3);
      // An injected HyperText would be an iframe[srcdoc] inside the Label Studio root.
      expect(await countAnywhere(page, ".label-studio-root iframe[srcdoc], iframe[srcdoc]")).toBe(0);
      expect(await countAnywhere(page, "[onerror], [onload], hypertext")).toBe(0);
      expect(await pwnedAnywhere(page)).toEqual([]);
      expect(await csp.problems()).toEqual([]);
    });
  }
});

test.describe("Label Studio vendored build (OCR screens) with hostile metadata", () => {
  for (const [name, route] of SCREENS) {
    test(`${name} screen`, async ({ page }) => {
      test.setTimeout(60000);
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
      const csp = await watchCsp(page);
      await signIn(page, { projectData: JSON.stringify(project) });
      await page.goto(route);

      // The vendored Label Studio build mounted into its root, and the metadata table shows the hostile
      // value as text.
      await expect(page.locator(".label-studio-root *").first()).toBeAttached({ timeout: 20000 });
      await expect(page.getByText("Parent MetaData")).toBeVisible({ timeout: 20000 });
      await expect(page.getByText("<img src=x onerror=window.__pwned=1>")).toBeVisible();
      expect(await page.locator("img[onerror], [onerror]").count()).toBe(0);
      // "Parent Image" must not open a javascript: URL (some screens do not offer the button for this role).
      const parentImage = page.getByRole("button", { name: "Show Parent Image" });
      if (await parentImage.count()) {
        // dispatchEvent: on these screens the label-studio panel overlaps the button, so a pointer click misses it.
        await parentImage.dispatchEvent("click");
        expect(await page.evaluate(() => window.__opened)).toEqual([]);
      }
      expect(await pwnedAnywhere(page)).toEqual([]);
      expect(await countAnywhere(page, "[onerror], [onload]")).toBe(0);
      expect(await csp.problems()).toEqual([]);
    });
  }
});
