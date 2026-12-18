const { defineConfig, devices } = require("@playwright/test");
const { writeFakeWav } = require("./e2e/support/fakeAudio");

// The voice lab specs need a fake microphone, so they run only in the voice-* projects below and are kept out of
// desktop and mobile. (voice-lsf-contract.spec.js needs no microphone and stays in desktop.)
const VOICE_MIC_SPECS = /voice-lab\.spec\.js/;
const VOICE_CSP_SPEC = /voice-lab-enforced\.spec\.js/;
const FAKE_MIC = {
  permissions: ["microphone"],
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${writeFakeWav()}`,
    ],
  },
};

module.exports = defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : "list",
  webServer: [
    {
      command: "npx serve -s build -l 4173",
      url: "http://localhost:4173",
      reuseExistingServer: !process.env.CI,
    },
    {
      // The same production build behind the Content-Security-Policy the host will enforce.
      command: "node e2e/support/cspServer.js 4174 build",
      url: "http://localhost:4174",
      reuseExistingServer: !process.env.CI,
    },
  ],
  use: {
    baseURL: "http://localhost:4173",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: [/responsive\.spec\.js|csp\.spec\.js/, VOICE_MIC_SPECS, VOICE_CSP_SPEC],
    },
    {
      // A real phone descriptor (mobile user agent, touch, device scale
      // factor, isMobile) narrowed to 360 x 740.
      name: "mobile",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
      },
      // voice-lsf-contract runs on the desktop project only: Label Studio's own phone layout is phase 4-5 work.
      testIgnore: [
        /a11y\.spec\.js|csp\.spec\.js|xss\.spec\.js|audio\.spec\.js|changePassword\.spec\.js|voice-lsf-contract\.spec\.js/,
        VOICE_MIC_SPECS,
        VOICE_CSP_SPEC,
      ],
    },
    {
      // The voice lab (REACT_APP_VOICE_LAB=1 build) with a fake microphone playing e2e/.generated/voice-fake.wav.
      name: "voice-desktop",
      testMatch: VOICE_MIC_SPECS,
      use: { ...devices["Desktop Chrome"], ...FAKE_MIC },
    },
    {
      name: "voice-mobile",
      testMatch: VOICE_MIC_SPECS,
      use: { ...devices["Pixel 7"], viewport: { width: 360, height: 740 }, ...FAKE_MIC },
    },
    {
      // The lab under the enforced Content-Security-Policy: zero violations while recording and playing back.
      name: "voice-csp",
      testMatch: VOICE_CSP_SPEC,
      use: { ...devices["Desktop Chrome"], ...FAKE_MIC, baseURL: "http://localhost:4174" },
    },
    {
      // Every screen of the production build under the enforced Content-Security-Policy: zero violations.
      name: "csp",
      testMatch: /csp\.spec\.js/,
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4174" },
    },
  ],
});
