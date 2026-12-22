const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");
const { signInAs } = require("./support/session");

// Role mode of mockApi: every role signs in and is answered from the fixtures recorded from the seeded, pinned backend
// (e2e/fixtures/real/), strictly. /projects is open to every role (route guard, D3).

const QA = "Kokborok QA review (seed)";
const SUPER_CHECK = "Text audit with super-check (seed)";

// Who sees which project on the pinned backend (tasks/3.0-3b.md): the manager (4) manages the QA project's workspace;
// the super checker (3) is not in it; the admin (6, no superuser) gets HTTP 400 for the list (K-57).
const SEES_QA = new Set([1, 2, 4, 5]);
// One thing each other role does see, so that "no QA project" is never true only because nothing has rendered yet.
const SEES_INSTEAD = { 3: SUPER_CHECK, 6: "No records" };

for (const role of [1, 2, 3, 4, 5, 6]) {
  test(`role ${role} sees the project list from recorded fixtures`, async ({ page }) => {
    const api = await mockApi(page, { role });
    await signInAs(page, role, { route: "/projects" });
    await expect(page.getByText(SEES_QA.has(role) ? QA : SEES_INSTEAD[role]).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    if (!SEES_QA.has(role)) await expect(page.getByText(QA)).toHaveCount(0);
    api.expectNoUnmatched();
  });
}

test("the legacy mode still answers role 5 and empty lists", async ({ page }) => {
  const api = await mockApi(page);
  await signInAs(page, 5, { route: "/projects" });
  await page.waitForLoadState("networkidle");
  expect(api.calls.some((c) => c.key === "GET /users/account/me/fetch/")).toBe(true);
  await expect(page.getByText("No records").first()).toBeVisible();
});

test("strict mode answers 501 and lists the request", async ({ page }) => {
  const api = await mockApi(page, { role: 5 });
  await signInAs(page, 5, { route: "/projects" });
  await page.waitForLoadState("networkidle");
  const status = await page.evaluate(async () => (await fetch("http://api.test/no/such/path/")).status);
  expect(status).toBe(501);
  expect(api.unmatched).toEqual(["GET /no/such/path/"]);
  expect(() => api.expectNoUnmatched()).toThrow("mockApi: no fixture for: GET /no/such/path/");
});

test("an override answers a mutation", async ({ page }) => {
  const api = await mockApi(page, {
    role: 1,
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
  api.expectNoUnmatched();
});
