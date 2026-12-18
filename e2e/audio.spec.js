const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const { projectOf, taskOf, reviewChain } = require("./support/lsfFixtures");

// The audio screens fetch task `audio_url`, which other users write. The access token may go to the backend
// proxy only, never to the raw audio_url host. (No CSP here: a CSP would stop the request before it leaves,
// and this test is about what the app sends.)

const SCREENS = [
  ["audio transcription", "/#/projects/1/AudioTranscriptionLandingPage/5"],
  ["review audio transcription", "/#/projects/1/ReviewAudioTranscriptionLandingPage/5"],
  ["super checker audio transcription", "/#/projects/1/SuperCheckerAudioTranscriptionLandingPage/5"],
  ["all audio transcription", "/#/projects/1/AllAudioTranscriptionLandingPage/5"],
];

async function visit(page, route, audioUrl) {
  const project = projectOf("AcousticNormalisedTranscriptionEditing", { revision_loop_count: 3 });
  const seen = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/evil\.test|sarvam-benchmark|get_audio_file/.test(url)) {
      seen.push({ url, authorization: request.headers()["authorization"] || null });
    }
  });
  // Same-origin-policy aside, answer the audio hosts so the page does not wait on the network.
  await page.route(/https:\/\/(evil\.test|sarvam-benchmark\.objectstore\.e2enetworks\.net)\/.*/, (r) =>
    r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "" })
  );
  await mockApi(page, {
    fixtures: {
      "GET /projects/1": project,
      "GET /task/5": taskOf({ audio_url: audioUrl, audio_duration: 10, sentences: [] }),
      "GET /task/5/annotations": reviewChain,
      "GET /task/5/predictions": [],
      "GET /task/get_audio_file": "AAAA",
    },
  });
  await page.addInitScript((p) => {
    localStorage.setItem("shoonya_access_token", "secret-access-token");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
    localStorage.setItem("projectData", JSON.stringify(p));
  }, project);
  await page.goto(route);
  await page.waitForTimeout(2500);
  return seen;
}

for (const [name, route] of SCREENS) {
  test.describe(`${name} screen`, () => {
    test("a hostile audio_url host receives no Authorization header", async ({ page }) => {
      const seen = await visit(page, route, "https://evil.test/a.mp3");
      const toEvil = seen.filter((r) => r.url.startsWith("https://evil.test/"));
      expect(toEvil.length).toBeGreaterThan(0); // the screen did fetch the URL...
      expect(toEvil.every((r) => r.authorization === null)).toBe(true); // ...without the token
    });

    test("a mapped prefix hidden inside a hostile URL is not proxied or authenticated", async ({ page }) => {
      const seen = await visit(
        page,
        route,
        "https://evil.test/?https://asr-transcription.objectstore.e2enetworks.net/a.mp3"
      );
      expect(seen.some((r) => r.url.includes("get_audio_file"))).toBe(false);
      expect(seen.filter((r) => r.url.startsWith("https://evil.test/")).every((r) => r.authorization === null)).toBe(true);
    });

    test("a mapped private bucket still goes through the backend proxy with the token", async ({ page }) => {
      const seen = await visit(page, route, "https://asr-transcription.objectstore.e2enetworks.net/f/a.mp3");
      const proxied = seen.filter((r) => r.url.startsWith("http://api.test/task/get_audio_file/"));
      expect(proxied.length).toBeGreaterThan(0);
      expect(proxied[0].url).toContain("audio_url=asr-transcription/f/a.mp3");
      expect(proxied[0].authorization).toBe("JWT secret-access-token");
    });

    test("a public bucket is fetched with no Authorization header", async ({ page }) => {
      const seen = await visit(page, route, "https://sarvam-benchmark.objectstore.e2enetworks.net/a.wav");
      const direct = seen.filter((r) => r.url.startsWith("https://sarvam-benchmark."));
      expect(direct.length).toBeGreaterThan(0);
      expect(direct.every((r) => r.authorization === null)).toBe(true);
    });
  });
}
