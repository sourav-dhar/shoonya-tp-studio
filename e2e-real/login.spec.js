// Every role signs in through the real UI against the seeded backend (3.0-5). Read-only.
const { test, expect } = require("./support/test");
const { account } = require("./support/accounts");
const { loginViaUi } = require("./support/login");
const { searchProjects } = require("./support/projects");

const QA = "Kokborok QA review (seed)";
const ROLES = [
  ["annotator", 1],
  ["reviewer", 2],
  ["superchecker", 3],
  ["manager", 4],
  ["owner", 5],
  ["admin", 6],
];
const SEES_QA = new Set(["annotator", "reviewer", "owner"]);

for (const [key, role] of ROLES) {
  test(`${key} (role ${role}) logs in and lands on the project list`, async ({ page }) => {
    expect(account(key).role).toBe(role);
    await loginViaUi(page, key);
    await expect(page).toHaveURL(/#\/projects$/);
    await expect(page.getByPlaceholder("Search")).toBeVisible();
    if (SEES_QA.has(key)) await expect(await searchProjects(page, QA)).toBeVisible();
  });
}

test("an inactive account is refused with the server's message", async ({ page }) => {
  await loginViaUi(page, "inactive");
  await expect(page.getByText("User is inactive.")).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
});

test("a wrong password shows the server's message", async ({ page }) => {
  await loginViaUi(page, "annotator", { password: `${account("annotator").password}x` });
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
});
