const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// The backend ends every earlier session when the password changes and returns fresh tokens. The page must
// store them and keep the person signed in, not drop them on the landing page as "session expired".

test("changing the password keeps the person signed in with the fresh tokens", async ({ page }) => {
  let changed = false;
  const authorizations = [];
  await mockApi(page, {
    fixtures: {
      "PATCH /users/account/1/update_my_password": () => {
        changed = true;
        return { message: "User password changed.", access: "new-access", refresh: "new-refresh" };
      },
    },
  });
  // Like the real backend after the change: the old access token is refused.
  await page.route("http://api.test/**", async (route) => {
    const request = route.request();
    const authorization = request.headers()["authorization"];
    if (authorization) authorizations.push({ path: new URL(request.url()).pathname, authorization });
    if (changed && authorization === "JWT old-access") {
      return route.fulfill({
        status: 401,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ detail: "Given token not valid for any token type", code: "token_not_valid" }),
      });
    }
    return route.fallback();
  });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("shoonya_access_token", "old-access");
      localStorage.setItem("shoonya_refresh_token", "old-refresh");
      localStorage.setItem("email_id", "test@example.com");
    }
  });

  await page.goto("/#/Change-Password");
  const fields = page.getByPlaceholder(/password/i);
  await fields.nth(0).fill("old-pw");
  await fields.nth(1).fill("N3w-passw0rd!");
  await fields.nth(2).fill("N3w-passw0rd!");
  await page.getByRole("button", { name: "Submit" }).click();

  await expect(page.getByText("Password changed")).toBeVisible();
  expect(await page.evaluate(() => [localStorage.getItem("shoonya_access_token"), localStorage.getItem("shoonya_refresh_token")])).toEqual([
    "new-access",
    "new-refresh",
  ]);

  // Go on using the app: the next pages are served with the new token and nobody is sent to the landing page.
  await page.getByRole("link", { name: "Projects" }).click();
  await expect(page).toHaveURL(/#\/projects/);
  await expect(page.getByText("Your session expired, please log in again.")).toHaveCount(0);
  await page.waitForTimeout(500);
  const afterChange = authorizations.slice(authorizations.findIndex((a) => a.path.endsWith("update_my_password/")) + 1);
  expect(afterChange.length).toBeGreaterThan(0);
  expect(afterChange.every((a) => a.authorization === "JWT new-access")).toBe(true);
});
