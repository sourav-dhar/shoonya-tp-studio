// Phonetic typing outside Label Studio, on a desktop and on a phone-sized screen: the transliteration page, its
// toolbar and the spelling help, under no network but the app's own.
const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

const open = async (page) => {
  const api = await mockApi(page);
  await page.addInitScript(() => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
  });
  await page.goto("/#/transliteration/");
  await expect(page.getByRole("group", { name: "Phonetic typing" })).toBeVisible();
  return api;
};

const field = (page) => page.getByPlaceholder("Enter text here...");
const bar = (page) => page.getByRole("group", { name: "Phonetic typing" });

test("Hindi by default, Bengali by choice, and the Roman spelling back", async ({ page }) => {
  await open(page);
  await field(page).pressSequentially("namaste ");
  await expect(field(page)).toHaveValue("नमस्ते ");
  await bar(page).getByRole("combobox", { name: "Script" }).selectOption("bengali");
  await field(page).pressSequentially("bangla");
  await expect(field(page)).toHaveValue("नमस्ते বাংলা");
  await bar(page).getByRole("button", { name: "Undo spelling" }).click();
  await expect(field(page)).toHaveValue("नमस्ते bangla");
  await expect(page.getByRole("button", { name: "Copy Text" })).toBeEnabled();
});

test("the toolbar and the spelling help fit the screen", async ({ page }) => {
  await open(page);
  const { width, height } = page.viewportSize();
  const inside = async (locator) => {
    const box = await locator.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
  };
  await inside(bar(page));
  await bar(page).getByRole("button", { name: "Spelling help" }).click();
  const help = page.getByRole("dialog", { name: "How to spell" });
  await expect(help).toContainText("नमस्ते");
  // The panel grows into place.
  await expect(async () => inside(help)).toPass();
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
});

test("the rules arrive as their own files, and a failed load is said, not hidden", async ({ page }) => {
  // Every script file asked for after the page is up is refused: the rules cannot load.
  const api = await open(page);
  await page.route("**/static/js/*.chunk.js", (route) => route.abort());
  await bar(page).getByRole("combobox", { name: "Script" }).selectOption("bengali");
  await field(page).pressSequentially("ami");
  await expect(bar(page).getByRole("alert")).toContainText("could not be loaded");
  await expect(field(page)).toHaveValue("ami");
  expect(api.calls.filter((call) => call.url.includes("xlit"))).toEqual([]);
});
