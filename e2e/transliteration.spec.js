const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// The standalone transliteration page (/#/transliteration/) hosts a real transliteration input and needs no
// backend data. The AI4Bharat service is mocked: nothing here reaches the network.
const XLIT = "https://xlit-api.ai4bharat.org";

async function signInAndOpenPage(page) {
  await mockApi(page, { login: "ok" });
  await page.goto("/#/");
  await page.getByRole("button", { name: "Log in" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill("test@example.com");
  await dialog.getByLabel("Password", { exact: true }).fill("pw");
  await dialog.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/#\/projects/);
  await page.goto("/#/transliteration/");
  // The library highlights the suggestion under the pointer; keep the pointer off the suggestion list.
  await page.mouse.move(1, 1);
  return page.getByPlaceholder("Enter text here...");
}

function recordXlit(page, handler) {
  const seen = [];
  page.route(`${XLIT}/**`, async (route) => {
    const request = route.request();
    seen.push({ url: request.url(), headers: request.headers() });
    return handler(route, request);
  });
  return seen;
}

const answer = (route, result) =>
  route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({ success: true, result }),
  });

test("typing a Latin word shows native-script suggestions and picking one inserts it", async ({ page }) => {
  const seen = recordXlit(page, (route) => answer(route, ["नमस्ते", "नमस्कार"]));
  const hosts = [];
  page.on("request", (request) => hosts.push(new URL(request.url()).hostname));
  const box = await signInAndOpenPage(page);

  await box.focus(); // not click: a pointer resting on the suggestion list would highlight another suggestion
  await box.pressSequentially("namaste");
  await expect(page.getByText("नमस्ते", { exact: true })).toBeVisible();
  await box.press("Space"); // takes the highlighted suggestion (clicking one is covered in the Jest suite)
  await expect(box).toHaveValue("नमस्ते ");

  const lookup = seen.find((entry) => entry.url === `${XLIT}/tl/hi/namaste`);
  expect(lookup).toBeTruthy();
  // no token, no cookie, no other header that identifies the user
  expect(lookup.headers.authorization).toBeUndefined();
  expect(lookup.headers.cookie).toBeUndefined();
  expect(hosts.filter((host) => /(^|\.)shoonya\.ai4bharat\.org$/.test(host))).toEqual([]);
});

test("a failing service never blocks typing", async ({ page }) => {
  recordXlit(page, (route) => route.abort());
  const box = await signInAndOpenPage(page);

  await box.focus(); // not click: a pointer resting on the suggestion list would highlight another suggestion
  await box.pressSequentially("kuch bhi likho ");
  await expect(box).toHaveValue("kuch bhi likho ");
  await expect(page.getByTestId("rt-suggestions-list")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("Kokborok is offered and gets Bengali-script suggestions", async ({ page }) => {
  const seen = recordXlit(page, (route) => answer(route, ["আমি"]));
  const box = await signInAndOpenPage(page);

  // by keyboard: the legacy picker is only a few pixels wide on a phone
  const picker = page.getByRole("combobox");
  await picker.fill("Kokborok");
  await expect(page.getByRole("option", { name: "Kokborok (Bengali script)" })).toBeAttached();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(picker).toHaveValue("Kokborok (Bengali script)");
  await box.focus(); // not click: a pointer resting on the suggestion list would highlight another suggestion
  await box.pressSequentially("ami");
  await expect(page.getByText("আমি", { exact: true })).toBeVisible();
  await box.press("Space");
  await expect(box).toHaveValue("আমি ");
  expect(seen.map((entry) => entry.url)).toContain(`${XLIT}/tl/bn/ami`);
});
