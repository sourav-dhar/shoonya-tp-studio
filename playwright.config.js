const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "e2e",
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : "list",
  webServer: {
    command: "npx serve -s build -l 4173",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
  use: {
    baseURL: "http://localhost:4173",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 740 },
        hasTouch: true,
        isMobile: true,
      },
      // Enabled in Task 7 once the landing page is responsive.
      testIgnore: /login\.spec\.js/,
    },
  ],
});
