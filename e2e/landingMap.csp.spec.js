const { test, expect } = require("@playwright/test");
const { violationsAnywhere } = require("./support/frames");
const { mockApi } = require("./support/mockApi");

// The landing map plays behind the enforced Content-Security-Policy (`npm run e2e:csp`).

test("the landing map plays under the enforced policy", async ({ page }) => {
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
  const map = page.getByRole("img", { name: /Map of India/ });
  // Through the zoom to the first languages.
  await expect(map).toHaveAttribute("data-stop", "syl", { timeout: 25000 });

  expect([...problems, ...(await violationsAnywhere(page))]).toEqual([]);
});
