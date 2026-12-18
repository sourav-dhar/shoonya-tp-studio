const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// No page of the app may talk to AI4Bharat's Shoonya backend or write to its glossary service.
const FORBIDDEN = /(^|\.)shoonya\.ai4bharat\.org$|^glossary-api\.ai4bharat\.org$/;

function watchOutgoing(page) {
  const hosts = [];
  page.on("request", (request) => {
    try {
      hosts.push(new URL(request.url()).hostname);
    } catch (error) {
      // data: and blob: URLs have no host worth checking
    }
  });
  return hosts;
}

test("the landing and login pages send nothing to AI4Bharat's Shoonya backend", async ({ page }) => {
  await mockApi(page, { login: "fail" });
  const hosts = watchOutgoing(page);

  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill("test@example.com");
  await dialog.getByLabel("Password", { exact: true }).fill("wrong");
  await dialog.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Invalid credentials")).toBeVisible();

  expect(hosts.filter((host) => FORBIDDEN.test(host))).toEqual([]);
  expect(hosts).toContain("api.test"); // the watcher does see the app's own calls
});

test("a signed-in page load sends nothing to AI4Bharat's Shoonya backend either", async ({ page }) => {
  await mockApi(page, { login: "ok" });
  const hosts = watchOutgoing(page);

  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill("test@example.com");
  await dialog.getByLabel("Password", { exact: true }).fill("pw");
  await dialog.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/#\/projects/);

  expect(hosts.filter((host) => FORBIDDEN.test(host))).toEqual([]);
});
