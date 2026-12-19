const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { violationsAnywhere } = require("../e2e/support/frames");

// The shipped bundle (build/, made with the live build values) must start with no network under the enforced
// Content-Security-Policy. Every request that does not go to the local server is answered with 503 and its origin is
// recorded; the origins are never printed, because one of them is the live API address, a masked secret in CI.
const LOCAL = "http://localhost:4176/";

test("the shipped bundle loads the landing page without the network, under the enforced CSP", async ({ page }) => {
  const foreign = new Set();
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(LOCAL)) return route.continue();
    foreign.add(new URL(url).origin);
    return route.fulfill({ status: 503, body: "no network in the release smoke test" });
  });

  const problems = [];
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push(`${event.effectiveDirective} blocked ${event.blockedURI || "inline"}`);
    });
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error && error.name ? error.name : "error"} (message not shown: it may name the API)`));
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to /i.test(message.text())) {
      problems.push("console: a Content-Security-Policy refusal");
    }
  });

  await page.goto("/#/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Every language of Tripura, on one sheet." })
  ).toBeVisible();
  // Let late work (lazy chunks, timers, fonts) finish before reading the counters.
  await page.waitForTimeout(1500);

  expect(problems, "page errors and policy refusals").toEqual([]);
  // A violation line names the blocked address, which can be the live API: report only how many there were.
  expect((await violationsAnywhere(page)).length, "Content-Security-Policy violations").toBe(0);
  // How many foreign origins the page tried (never which): the page is expected to need none to render.
  expect(foreign.size, "origins other than the local server that the landing page asked for").toBe(0);
});

// A control for the harness itself: a request to any other origin is stopped here (a recorded 503), so the test above
// cannot pass because some foreign request quietly went out. An <img> to an address that cannot exist is allowed by the
// policy (img-src https:), reaches the router and must come back as an error.
test("the harness stops traffic to any other origin", async ({ page }) => {
  const foreign = [];
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(LOCAL)) return route.continue();
    foreign.push(new URL(url).origin);
    return route.fulfill({ status: 503, body: "no network in the release smoke test" });
  });
  await page.goto("/#/");
  const failed = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(false);
        img.onerror = () => resolve(true);
        img.src = "https://control.example.invalid/pixel.png";
      })
  );
  expect(failed).toBe(true);
  expect(foreign).toContain("https://control.example.invalid");
});

// K-99: the landing page needs few chunks, so a build whose lazy chunks cannot load (a wrong public path, a file the
// server refuses, a script the policy blocks) would still pass the first test. Every chunk the manifest lists is
// loaded as a script from the page, as the router does for a screen, and none may fail or violate the policy.
test("every lazy chunk the manifest lists loads under the enforced CSP", async ({ page }) => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "build", "asset-manifest.json"), "utf8"));
  const chunks = Object.values(manifest.files).filter((file) => /^\/static\/js\/[^/]+\.chunk\.js$/.test(file));
  expect(chunks.length, "chunks listed in asset-manifest.json").toBeGreaterThan(5);
  await page.route("**/*", (route) =>
    route.request().url().startsWith(LOCAL) ? route.continue() : route.fulfill({ status: 503, body: "no network in the release smoke test" })
  );
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push(event.effectiveDirective);
    });
  });
  await page.goto("/#/");
  const failed = await page.evaluate(
    (urls) =>
      Promise.all(
        urls.map(
          (url) =>
            new Promise((resolve) => {
              const script = document.createElement("script");
              script.src = url;
              script.onload = () => resolve(null);
              script.onerror = () => resolve(url);
              document.head.appendChild(script);
            })
        )
      ),
    chunks
  );
  expect(failed.filter(Boolean).length, "lazy chunks that failed to load").toBe(0);
  expect((await violationsAnywhere(page)).length, "Content-Security-Policy violations").toBe(0);
});
