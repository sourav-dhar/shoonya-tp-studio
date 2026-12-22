// `roleApi(role, options)` is mockApi in role mode; a request it had no answer for fails the test at teardown.
const { test, expect } = require("./support/roleTest");
const { mockApi } = require("./support/mockApi");
const { signInAs } = require("./support/session");

// Role mode of mockApi: every role signs in and is answered from the fixtures recorded from the seeded, pinned backend
// (e2e/fixtures/real/), strictly. /projects is open to every role (route guard, D3).

const QA = "Kokborok QA review (seed)";
const SUPER_CHECK = "Text audit with super-check (seed)";

// Who sees which project on the pinned backend (tasks/3.0-3b.md): the manager (4) manages the QA project's workspace;
// the super checker (3) is not in it; the admin (6, no superuser) gets HTTP 400 for the list (K-57).
const SEES_QA = new Set([1, 2, 4, 5]);
// What each other role sees instead. "No records" is also on the screen before the list answers, so every test first
// waits for the list's own response and checks its status.
const SEES_INSTEAD = { 3: SUPER_CHECK, 6: "No records" };

// Call before the navigation: resolves with the answer to the project list request.
function projectList(page) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      response.url().startsWith("http://api.test/projects/projects_list/optimized/")
  );
}

for (const role of [1, 2, 3, 4, 5, 6]) {
  test(`role ${role} sees the project list from recorded fixtures`, async ({ page, roleApi }) => {
    await roleApi(role);
    const answered = projectList(page);
    await signInAs(page, role, { route: "/projects" });
    expect((await answered).status()).toBe(role === 6 ? 400 : 200);
    await expect(page.getByText(SEES_QA.has(role) ? QA : SEES_INSTEAD[role]).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    if (!SEES_QA.has(role)) await expect(page.getByText(QA)).toHaveCount(0);
  });
}

test("the legacy mode still answers role 5 and empty lists", async ({ page }) => {
  const api = await mockApi(page);
  const answered = projectList(page);
  await signInAs(page, 5, { route: "/projects" });
  expect((await answered).status()).toBe(200);
  await page.waitForLoadState("networkidle");
  expect(api.calls.some((c) => c.key === "GET /users/account/me/fetch/")).toBe(true);
  await expect(page.getByText("No records").first()).toBeVisible();
});

test("strict mode answers 501 and lists the request", async ({ page, roleApi }) => {
  const api = await roleApi(5);
  await signInAs(page, 5, { route: "/projects" });
  await page.waitForLoadState("networkidle");
  const status = await page.evaluate(async () => (await fetch("http://api.test/no/such/path/")).status);
  expect(status).toBe(501);
  expect(api.unmatched).toEqual(["GET /no/such/path/"]);
  expect(() => api.expectNoUnmatched()).toThrow("mockApi: no fixture for: GET /no/such/path/");
  api.unmatched.length = 0; // this 501 is the point of the test; anything else unanswered still fails it at teardown
});

test("an override answers a mutation", async ({ page, roleApi }) => {
  const api = await roleApi(1, {
    overrides: { "PATCH /users/account/update/": { status: 200, body: { ok: true } } },
  });
  await signInAs(page, 1, { route: "/projects" });
  await page.waitForLoadState("networkidle");
  const answer = await page.evaluate(async () => {
    const response = await fetch("http://api.test/users/account/update/", { method: "PATCH" });
    return { status: response.status, body: await response.json() };
  });
  expect(answer).toEqual({ status: 200, body: { ok: true } });
  expect(api.calls.map((c) => c.key)).toContain("PATCH /users/account/update/");
});
