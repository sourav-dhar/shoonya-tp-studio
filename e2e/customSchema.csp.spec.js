const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const { projectOf, taskOf } = require("./support/lsfFixtures");
const { violationsAnywhere, pwnedAnywhere } = require("./support/frames");
const F = require("./support/customSchemaFixtures");

// SPIKE (pipeline card P0-1): the generated keep/drop form, a hostile 50,000-character document, a hotkey, a
// conditional view and a submit, on the production build behind the enforced Content-Security-Policy (run by
// `npm run e2e:csp`). Any violation, console CSP error or uncaught page error fails the test.

test("the generated keep/drop form works under the enforced policy", async ({ page }) => {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push(`event: ${event.effectiveDirective} blocked ${event.blockedURI || "inline"}`);
    });
  });
  const problems = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to /i.test(message.text())) problems.push(`console: ${message.text().slice(0, 300)}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${String(error).slice(0, 300)}`));

  const posts = [];
  const project = projectOf("CustomAnnotation", { label_config: F.KEEP_DROP_XML, revision_loop_count: 3 });
  await mockApi(page, {
    fixtures: {
      "GET /projects/1": project,
      "GET /task/5": taskOf(F.keepDropData(F.hostileDocument(50000), "javascript:window.__pwned=1")),
      "GET /task/5/annotations": [],
      "GET /task/5/predictions": [],
      "GET /users/account/me/fetch": { id: 1, email: "annotator@a.test", first_name: "Test", last_name: "User", role: 1, organization: { id: 1, title: "Test" } },
      "POST /annotation": (request) => {
        posts.push(request.postDataJSON());
        return { id: 99 };
      },
    },
  });
  await page.addInitScript((p) => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "annotator@a.test");
    localStorage.setItem("projectData", JSON.stringify(p));
  }, project);

  await page.goto("/#/projects/1/task/5");
  await page.getByRole("button", { name: "Submit" }).waitFor({ timeout: 20000 });
  await expect(page.locator(".lsf-richtext__container")).toContainText("the literal text $f_url must stay literal");
  await page.locator("body").click({ position: { x: 5, y: 300 } });
  await page.keyboard.press("d");
  await expect(page.getByText("Why drop it?")).toBeVisible();
  await page.locator(".ant-checkbox-wrapper").filter({ hasText: "Spam or advertising" }).click();
  await page.getByRole("button", { name: "Submit" }).click();
  await expect.poll(() => posts.length).toBe(1);

  await page.waitForTimeout(1500);
  expect([...problems, ...(await violationsAnywhere(page))]).toEqual([]);
  expect(await pwnedAnywhere(page)).toEqual([]);
});
