const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  // One retry in CI: a test that passes only on retry is reported as flaky (scripts/ci/flaky-report.js).
  retries: process.env.CI ? 1 : 0,
  // The JSON report feeds the flaky report and the skipped-test counts (scripts/ci/).
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }], ["json", { outputFile: "reports/pw-results.json" }]]
    : [["list"], ["json", { outputFile: "reports/pw-results.json" }]],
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
      // Only *.spec.js files are Playwright tests; Node unit tests next to them run with npm run test:scripts.
      testMatch: /.*\.spec\.js$/,
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /responsive\.spec\.js|csp\.spec\.js/,
    },
    {
      // A real phone descriptor (mobile user agent, touch, device scale
      // factor, isMobile) narrowed to 360 x 740.
      name: "mobile",
      testMatch: /.*\.spec\.js$/,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 360, height: 740 },
      },
      testIgnore: /a11y\.spec\.js|csp\.spec\.js|customSchema\.spec\.js|xss\.spec\.js|audio\.spec\.js|changePassword\.spec\.js|annotation[A-Za-z]*\.spec\.js/,
    },
    {
      // Every screen of the production build under the enforced Content-Security-Policy: zero violations.
      name: "csp",
      testMatch: /csp\.spec\.js/,
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4174" },
    },
  ],
});
