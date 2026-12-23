const { test, expect } = require("@playwright/test");
const { violationsAnywhere } = require("./support/frames");
const { mockApi } = require("./support/mockApi");

// The dialect map plays behind the enforced Content-Security-Policy (`npm run e2e:csp`).

test("the dialect map plays under the enforced policy", async ({ page }) => {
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

  await mockApi(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/#/");
  const band = page.getByRole("region", { name: "Tripura's languages, place by place" });
  await band.locator("[data-stage]").scrollIntoViewIfNeeded();
  await expect(band).toHaveAttribute("data-state", "done", { timeout: 25000 });

  expect([...problems, ...(await violationsAnywhere(page))]).toEqual([]);
});
