const { test, expect } = require("@playwright/test");
const { mockApi } = require("./support/mockApi");

// document.fonts.check() returns true for families that were never declared, so
// it cannot prove a font shipped. Loading the family and requiring a loaded
// FontFace does: a production build whose Fontsource CSS was tree-shaken away
// yields zero faces.
async function loadedFaces(page, font, text) {
  return page.evaluate(
    async ([f, t]) => {
      const faces = await document.fonts.load(f, t);
      return faces.map((face) => `${face.family}:${face.status}`);
    },
    [font, text]
  );
}

test("self-hosted fonts are shipped and load", async ({ page }) => {
  await mockApi(page, { login: "ok" });
  await page.goto("/#/");
  await page.evaluate(() => document.fonts.ready);

  for (const [font, text] of [
    ['16px "Bricolage Grotesque Variable"', "Shoonya"],
    ['16px "Roboto"', "Shoonya"],
    ['16px "Anek Bangla Variable"', "বাংলা"],
  ]) {
    const faces = await loadedFaces(page, font, text);
    expect(faces.length, `${font} has no @font-face`).toBeGreaterThan(0);
    expect(faces.every((f) => f.endsWith(":loaded")), faces.join()).toBe(true);
  }
});

test("buttons show the ochre focus ring on keyboard focus", async ({ page }) => {
  await mockApi(page, { login: "ok" });
  await page.goto("/#/");
  const login = page.getByRole("button", { name: "Log in" });
  await page.keyboard.press("Tab");
  for (let i = 0; i < 6 && !(await login.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  const read = (prop) => login.evaluate((el, p) => getComputedStyle(el)[p], prop);
  expect(await read("outlineColor")).toBe("rgb(230, 165, 50)");
  expect(await read("outlineWidth")).toBe("2px");
  // Buttons transition box-shadow, so wait for the ink ring to settle.
  await expect.poll(() => read("boxShadow")).toContain("rgb(11, 31, 26)");
});
