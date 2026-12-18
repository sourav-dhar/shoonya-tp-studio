const { test, expect } = require("@playwright/test");
const { stubSpeechRecognition } = require("./support/voiceStubs");
const { violationsAnywhere } = require("./support/frames");

// The voice lab served with the Content-Security-Policy the host will enforce (e2e/support/csp.js): recording
// (AnalyserNode, no AudioWorklet), blob: playback and the dictation stub must produce zero violations.
// Chrome's own speech recognizer talks to Google outside the page's connect-src; that part is for the device run.

test("the lab records and plays back under the enforced policy with zero violations", async ({ page }) => {
  const problems = [];
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push(`${event.effectiveDirective} blocked ${event.blockedURI || "inline"}`);
    });
  });
  await page.addInitScript(stubSpeechRecognition);
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to /i.test(message.text())) problems.push(`console: ${message.text().slice(0, 300)}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${String(error).slice(0, 300)}`));

  await page.goto("/#/voice-lab");
  await expect(page.getByRole("heading", { name: "Voice lab" })).toBeVisible();
  await page.getByRole("button", { name: "Test recording" }).click();
  await expect(page.getByTestId("mic-state")).toHaveText(/recording/i);
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Stop recording" }).click();
  await expect(page.getByTestId("rec-audio")).toHaveAttribute("src", /^blob:/);
  await page.getByTestId("rec-audio").evaluate((audio) => audio.load());
  await page.getByRole("button", { name: "Test dictation" }).click();
  await expect(page.getByTestId("dict-final")).not.toHaveText("");
  await page.getByRole("button", { name: "Stop dictation" }).click();
  await page.waitForTimeout(500);

  expect([...problems, ...(await violationsAnywhere(page))]).toEqual([]);
});
