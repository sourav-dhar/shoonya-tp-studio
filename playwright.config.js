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

// E2E_REAL=1 (3.0-5): the same production bundle as the preview, against the real, seeded backend on localhost:8010
// (scripts/preview.sh up --ci-env --no-frontend). scripts/e2e-real.sh builds build-real/ and runs it; CI is the job
// e2e-real. Everything above is the mocked run and is not used then.
if (process.env.E2E_REAL === "1") {
  module.exports = defineConfig({
    testDir: "e2e-real",
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    // One database for the whole run: the specs run one at a time, and only the forms specs write.
    workers: 1,
    fullyParallel: false,
    // No HTML report: it embeds its data (step titles and errors, which can quote a password) as base64 that the
    // redaction of CI's artifacts cannot reach.
    reporter: process.env.CI
      ? [["github"], ["json", { outputFile: "reports/pw-results.json" }]]
      : [["list"], ["json", { outputFile: "reports/pw-results.json" }]],
    webServer: [
      {
        // 4175: 4174 is the CSP server's (K-51). On the loopback address only; a taken port fails.
        command: "npx serve -s build-real -l tcp://127.0.0.1:4175 -n --no-port-switching",
        url: "http://localhost:4175",
        reuseExistingServer: !process.env.CI,
      },
    ],
    use: {
      baseURL: "http://localhost:4175",
      timezoneId: "Asia/Kolkata",
      locale: "en-IN",
      trace: "retain-on-failure",
    },
    projects: [
      {
        // The recorded fixtures still have the shapes the live backend answers with (no browser).
        name: "contract",
        testMatch: /contract\.spec\.js$/,
      },
      {
        name: "real",
        testMatch: /.*\.spec\.js$/,
        testIgnore: /contract\.spec\.js$|[\\/]forms[\\/]/,
        dependencies: ["contract"],
        use: { ...devices["Desktop Chrome"] },
      },
      {
        // The release gate of the custom forms (P7-1, P7-2). These write, so they run after the read-only specs.
        name: "forms",
        testMatch: /[\\/]forms[\\/].*\.spec\.js$/,
        dependencies: ["real"],
        use: { ...devices["Desktop Chrome"] },
      },
    ],
  });
}
