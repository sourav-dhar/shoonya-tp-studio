const { test, expect } = require("@playwright/test");
const { violationsAnywhere } = require("./support/frames");
const { mockBuilder, useKeepDrop } = require("./support/schemaBuilder");

// Card P2-5: saving a form as a file and loading it behind the enforced Content-Security-Policy (`npm run e2e:csp`).

test("a form is saved and loaded under the enforced policy", async ({ page }) => {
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
  await page.goto("/#/annotation-schema/new");
  await useKeepDrop(page);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the form as a file" }).click();
  const file = await download;
  await page.getByTestId("schema-file").setInputFiles(await file.path());
  await expect(page.getByText(/^Loaded the file/)).toBeVisible();

  expect([...problems, ...(await violationsAnywhere(page))]).toEqual([]);
});
