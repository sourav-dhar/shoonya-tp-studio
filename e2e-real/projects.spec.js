// What the project list shows from the real backend (3.0-5). Read-only.
const { test, expect } = require("./support/test");
const { loginViaUi } = require("./support/login");
const { searchProjects } = require("./support/projects");

const QA = "Kokborok QA review (seed)";
const NEIGHBOUR = "Neighbour project (seed)";

// Signs in and resolves with the titles the backend listed (all of them: the pages are made in the browser), so that
// "not listed" is not "not on the screen yet" or "on another page".
async function projectList(page, key) {
  const answered = page.waitForResponse(
    (response) => response.request().method() === "GET" && response.url().includes("/projects/projects_list/optimized/")
  );
  await loginViaUi(page, key);
  const response = await answered;
  expect(response.status()).toBe(200);
  return (await response.json()).map((project) => project.title);
}

// `owner_plain` is an owner of the main organisation and not a superuser (P-53).
test("an organisation owner who is not a superuser sees no project of another organisation", async ({ page }) => {
  const titles = await projectList(page, "owner_plain");
  expect(titles).toContain(QA);
  expect(titles).not.toContain(NEIGHBOUR);
  await expect(await searchProjects(page, QA)).toBeVisible();
  await expect(await searchProjects(page, NEIGHBOUR)).toHaveCount(0);
});

// Today's behaviour, pinned (K-58): the backend shows a superuser every organisation's projects.
test("the superuser owner also sees the neighbour's project (K-58)", async ({ page }) => {
  expect(await projectList(page, "owner")).toContain(NEIGHBOUR);
  await expect(await searchProjects(page, NEIGHBOUR)).toBeVisible();
});

test("an annotator sees a published project they belong to", async ({ page }) => {
  const titles = await projectList(page, "annotator");
  expect(titles).toContain(QA);
  expect(titles).not.toContain(NEIGHBOUR);
  await expect(await searchProjects(page, QA)).toBeVisible();
});
