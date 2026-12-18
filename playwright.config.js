const { defineConfig, devices } = require("@playwright/test");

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
      testIgnore: /responsive\.spec\.js|csp\.spec\.js/,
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
      testIgnore: /a11y\.spec\.js|csp\.spec\.js|xss\.spec\.js|audio\.spec\.js|changePassword\.spec\.js|voice-lsf-contract\.spec\.js/,
    },
    {
      // Every screen of the production build under the enforced Content-Security-Policy: zero violations.
      name: "csp",
      testMatch: /csp\.spec\.js/,
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4174" },
    },
  ],
});
