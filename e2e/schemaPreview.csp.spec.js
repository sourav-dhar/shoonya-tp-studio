const { test, expect } = require("@playwright/test");
const { violationsAnywhere, pwnedAnywhere } = require("./support/frames");
const { mockBuilder, useKeepDrop } = require("./support/schemaBuilder");

// The live preview (pipeline card P2-2a) behind the enforced Content-Security-Policy (`npm run e2e:csp`).

test("the preview's annotation screen runs under the enforced policy", async ({ page }) => {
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

  await mockBuilder(page);
  await page.goto("/#/annotation-schema/new?dataset=7");
  await useKeepDrop(page);
  const region = page.getByRole("region", { name: "Preview (example, not saved)" });
  await expect(region.getByRole("heading", { name: "Keep this document?" })).toBeVisible();
  await page.getByRole("heading", { name: "Form builder" }).click();
  await page.keyboard.press("d");
  await expect(region.getByText("Why drop it?")).toBeVisible();

  await page.waitForTimeout(1000);
  expect([...problems, ...(await violationsAnywhere(page))]).toEqual([]);
  expect(await pwnedAnywhere(page)).toEqual([]);
});
