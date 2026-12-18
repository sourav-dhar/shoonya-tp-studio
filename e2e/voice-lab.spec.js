const { test, expect } = require("@playwright/test");
const { trackStreams, stubSpeechRecognition, hidePage } = require("./support/voiceStubs");

// V0-2 (docs/voice/tasks/V0-2.md, spec 4.1-4.4): the voice lab page with a FAKE microphone (a 440 Hz tone, see
// e2e/support/fakeAudio.js) and a stubbed recognizer. This proves the wiring: capture, recorder, level, events,
// release. It proves nothing about speech recognition or about any real phone.

const LAB = "/#/voice-lab";
const num = async (locator) => Number(await locator.getAttribute("data-value"));

async function record(page, ms = 2000) {
  await page.getByRole("button", { name: "Test recording" }).click();
  await expect(page.getByTestId("mic-state")).toHaveText(/recording/i);
  await page.waitForTimeout(ms);
  await page.getByRole("button", { name: "Stop recording" }).click();
}

test.describe("voice lab with a fake microphone", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(trackStreams);
  });

  test("recording test with the fake microphone", async ({ page }) => {
    await page.goto(LAB);
    await record(page, 2000);

    await expect(page.getByTestId("rec-type")).toContainText("audio/webm");
    await expect.poll(() => num(page.getByTestId("rec-size"))).toBeGreaterThan(0);
    expect(await num(page.getByTestId("rec-peak"))).toBeGreaterThan(0.01); // a tone is not silence
    expect(await num(page.getByTestId("rec-duration"))).toBeGreaterThan(1500);
    expect(await num(page.getByTestId("rec-bytes-per-minute"))).toBeGreaterThan(0);

    const player = page.getByTestId("rec-audio");
    await expect(player).toHaveAttribute("src", /^blob:/);
    // The browser can decode what we recorded.
    await expect
      .poll(() => player.evaluate((audio) => ({ ready: audio.readyState, error: audio.error && audio.error.code })))
      .toMatchObject({ error: null });
    await expect(page.getByTestId("mic-state")).toHaveText(/released/i);
    expect(
      await page.evaluate(() => window.__streams.every((s) => s.getTracks().every((t) => t.readyState === "ended")))
    ).toBe(true);
  });

  test("the microphone is released when the page is hidden", async ({ page }) => {
    await page.goto(LAB);
    await page.getByRole("button", { name: "Test recording" }).click();
    await expect(page.getByTestId("mic-state")).toHaveText(/recording/i);
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => window.__streams.some((s) => s.getTracks().some((t) => t.readyState === "live")))).toBe(true);

    await page.evaluate(hidePage);

    await expect(page.getByTestId("mic-state")).toHaveText(/released/i);
    expect(
      await page.evaluate(() => window.__streams.every((s) => s.getTracks().every((t) => t.readyState === "ended")))
    ).toBe(true);
    // the clip so far is kept and can be played back
    await expect(page.getByTestId("rec-audio")).toHaveAttribute("src", /^blob:/);
    await expect(page.getByTestId("rec-note")).toContainText(/left the page/i);
  });

  test("dictation test with a stubbed recognizer", async ({ page }) => {
    await page.addInitScript(stubSpeechRecognition);
    await page.goto(LAB);
    await page.getByLabel("Language").selectOption("bn-IN");
    await page.getByRole("button", { name: "Test dictation" }).click();
    await expect(page.getByTestId("dict-final")).toHaveText("আমি বাংলায় কথা বলছি");
    expect(await page.evaluate(() => window.__speechLang)).toBe("bn-IN");
    await page.getByRole("button", { name: "Stop dictation" }).click();
    await expect(page.getByTestId("dict-state")).toHaveText(/stopped/i);
    await expect(page.getByTestId("dict-final")).toHaveText("আমি বাংলায় কথা বলছি"); // kept after stop
  });

  test("dictation restarts when the recognizer ends by itself (Android behaviour)", async ({ page }) => {
    await page.addInitScript(stubSpeechRecognition, { script: [["এক", true]], endAfterResults: true });
    await page.goto(LAB);
    await page.getByRole("button", { name: "Test dictation" }).click();
    await expect.poll(() => page.evaluate(() => window.__speechStarts)).toBe(2);
    await expect(page.getByTestId("dict-restarts")).toHaveText("1");
    await page.getByRole("button", { name: "Stop dictation" }).click();
  });

  test("both at once: the recorder starts first, then the recognizer, and the first seconds are reported", async ({ page }) => {
    await page.addInitScript(stubSpeechRecognition);
    await page.goto(LAB);
    await page.getByRole("button", { name: "Test both at once" }).click();
    await expect(page.getByTestId("both-verdict")).toHaveText(/no conflict/i, { timeout: 15000 });
    expect(await num(page.getByTestId("both-results"))).toBeGreaterThan(0);
    expect(await num(page.getByTestId("both-peak"))).toBeGreaterThan(0.01);
    await expect(page.getByTestId("both-errors")).toHaveText("none");
    await expect(page.getByTestId("mic-state")).toHaveText(/released/i);
  });

  test("copy report: JSON with the facts, and no audio and no transcript", async ({ page }) => {
    await page.addInitScript(stubSpeechRecognition);
    await page.goto(LAB);
    await page.getByRole("button", { name: "Test dictation" }).click();
    await expect(page.getByTestId("dict-final")).toHaveText("আমি বাংলায় কথা বলছি");
    await page.getByRole("button", { name: "Stop dictation" }).click();
    await record(page, 1500);
    await page.getByRole("button", { name: "Copy report" }).click();

    const text = await page.getByTestId("report-json").inputValue();
    const report = JSON.parse(text);
    expect(report.userAgentFamily).toMatch(/chrome/i);
    expect(report.recording.mimeType).toContain("audio/webm");
    expect(report.recording.bytesPerSecond).toBeGreaterThan(0);
    expect(report.speech.finalCount).toBe(1);
    expect(report.errors).toEqual([]);
    expect(report.verdicts).toBeDefined();
    expect(text).not.toContain("blob:");
    expect(text).not.toContain("আমি বাংলায়"); // the transcript is never in the report, only its length
    expect(report.speech.finalChars).toBeGreaterThan(0);
  });

  test("the environment panel lists what this browser offers", async ({ page }) => {
    await page.goto(LAB);
    await expect(page.getByTestId("env-secure")).toHaveText("yes");
    await expect(page.getByTestId("env-mediarecorder")).toHaveText("yes");
    await expect(page.getByTestId("env-mime-audio/webm;codecs=opus")).toHaveText("yes");
  });

  test("no horizontal scroll", async ({ page }) => {
    await page.goto(LAB);
    await expect(page.getByRole("heading", { name: "Voice lab" })).toBeVisible();
    await record(page, 1200); // with results on screen
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
});
