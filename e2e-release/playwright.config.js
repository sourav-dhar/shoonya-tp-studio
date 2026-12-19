const path = require("path");
const { defineConfig, devices } = require("@playwright/test");

// The release smoke test: the production bundle that is about to be shipped, served behind the Content-Security-Policy
// the live host enforces, with no network at all. Run it after a production build (README "How to run each test
// layer"; RELEASE_BUILD_DIR names another build directory, used by the negative checks). Port 4176: 4174 is the CSP server of the main config, 4175 is reserved for 3.0-5 (K-51). The main
// playwright.config.js (testDir "e2e") never loads this directory, so the test-count ratchet and `--list` do not see it.
const ROOT = path.resolve(__dirname, "..");

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: /.*\.spec\.js$/,
  outputDir: path.join(ROOT, "test-results", "release"),
  retries: 0,
  forbidOnly: true,
  reporter: "list",
  webServer: {
    command: `node e2e/support/cspServer.js 4176 ${JSON.stringify(process.env.RELEASE_BUILD_DIR || "build")}`,
    cwd: ROOT,
    url: "http://localhost:4176",
    reuseExistingServer: false,
  },
  projects: [
    {
      name: "release",
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4176", serviceWorkers: "block" },
    },
  ],
});
