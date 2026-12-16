import { tokens } from "./tokens";
import { contrastRatio } from "./contrast";
import theme from "./theme";
import { createLegacyTheme } from "./legacyTheme";

describe("design tokens", () => {
  test.each(tokens.pairs.map((p) => [p.name, p]))(
    "every declared text pairing meets its WCAG minimum: %s",
    (_name, { fg, bg, min }) => {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
    }
  );

  test("declares at least one pairing", () => {
    expect(tokens.pairs.length).toBeGreaterThan(0);
  });

  test("contrastRatio matches known values", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(Math.abs(contrastRatio("#777777", "#FFFFFF") - 4.48)).toBeLessThan(0.05);
  });

  test("the MUI theme primary is the forest token", () => {
    expect(theme.palette.primary.main).toBe(tokens.color.forest);
  });

  test("the legacy theme uses the same primary", () => {
    expect(createLegacyTheme().palette.primary.main).toBe(tokens.color.forest);
  });
});

describe("focus ring", () => {
  test("the MUI theme restores the two-ring focus indicator on ButtonBase", () => {
    const focus =
      theme.components.MuiButtonBase.styleOverrides.root["&.Mui-focusVisible.Mui-focusVisible"];
    expect(focus.outline).toContain(tokens.color.ochre);
    expect(focus.boxShadow).toContain(tokens.color.ink);
  });

  test("the legacy theme restores it too", () => {
    const focus =
      createLegacyTheme().overrides.MuiButtonBase.root["&.Mui-focusVisible.Mui-focusVisible"];
    expect(focus.outline).toContain(tokens.color.ochre);
    expect(focus.boxShadow).toContain(tokens.color.ink);
  });

  test("the global rule keeps the ink shadow off text inputs", () => {
    const css = require("fs").readFileSync(
      require("path").resolve(__dirname, "../../index.css"),
      "utf8"
    );
    expect(css).toMatch(
      /:focus-visible:not\(input\):not\(textarea\):not\(select\)\s*\{[^}]*box-shadow/
    );
  });
});

describe("index.css custom properties", () => {
  // eslint-disable-next-line global-require
  const css = require("fs").readFileSync(
    require("path").resolve(__dirname, "../../index.css"),
    "utf8"
  );

  test.each(Object.entries(tokens.color))("--color-%s mirrors the token", (name, value) => {
    const kebab = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    expect(css).toContain(`--color-${kebab}: ${value};`);
  });

  test("--font-body and --font-display mirror the tokens", () => {
    expect(css).toContain(`--font-body: ${tokens.font.body};`);
    expect(css).toContain(`--font-display: ${tokens.font.display};`);
  });
});
