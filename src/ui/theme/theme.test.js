import theme, { themeOptions } from "./theme";
import tableTheme, { tableComponents } from "./tableTheme";
import { tokens } from "./tokens";
import { colourLiterals } from "./contrast";

const fs = require("fs");
const path = require("path");

const ALLOWED = ["styleOverrides", "defaultProps", "variants"];

describe("theme shape (3a-2b.1)", () => {
  test("every component override has only styleOverrides, defaultProps or variants", () => {
    const entries = [...Object.entries(themeOptions.components), ...Object.entries(tableComponents)];
    expect(entries.length).toBeGreaterThan(10);
    entries.forEach(([name, definition]) => {
      expect([name, Object.keys(definition).filter((key) => !ALLOWED.includes(key))]).toEqual([name, []]);
    });
  });

  test("no dead slot is declared", () => {
    const { components } = themeOptions;
    expect(components.MuiButton.styleOverrides.label).toBeUndefined();
    expect(components.MuiTab.styleOverrides.wrapper).toBeUndefined();
    expect(components.MUIDataTablePagination).toBeUndefined();
    expect(components.MUIDataTableToolbar).toBeUndefined();
    expect(components.MuiGrid).toBeUndefined();
    expect(components.MuiBox).toBeUndefined();
    expect(components.MUIDataTableBodyRow).toBeUndefined();
    expect(components.MUIDataTableHeadCell).toBeUndefined();
    expect(tableComponents.MuiButton.styleOverrides.label).toBeUndefined();
  });

  // P-151: the blocks that never applied stay dead. Reviving them would give every table a 674 px minimum height, hide
  // the filter chips and capitalise every cell (e-mails, titles) in about 30 tables.
  test.each([
    ["theme", theme],
    ["tableTheme", tableTheme],
  ])("no MUIDataTable minHeight, chip hiding or textTransform is live in %s", (_name, t) => {
    expect(t.components.MUIDataTable).toBeUndefined();
    expect(t.components.MUIDataTableFilterList).toBeUndefined();
    expect(t.components.MUIDataTableBodyCell).toBeUndefined();
    expect(t.components.MUIDataTableToolbar).toBeUndefined();
    expect(JSON.stringify(t.components)).not.toMatch(/674px|560px|capitalize/);
  });

  test("tableTheme keeps its own live filter panel and the global theme has none", () => {
    expect(tableTheme.components.MUIDataTableFilter.styleOverrides.checkboxFormControl).toEqual({
      minWidth: "120px",
    });
    expect(theme.components.MUIDataTableFilter).toBeUndefined();
  });
});

function stringLeaves(value, into = []) {
  if (typeof value === "string") into.push(value);
  else if (value && typeof value === "object") Object.values(value).forEach((child) => stringLeaves(child, into));
  return into;
}

describe("colourLiterals", () => {
  test("finds hex, rgb and named colours", () => {
    expect(colourLiterals("1px solid #fff")).toEqual(["#fff"]);
    expect(colourLiterals("rgb(224 224 224)")).toHaveLength(1);
    expect(colourLiterals("rgb(255 255 255 / 82%)")).toHaveLength(1);
    expect(colourLiterals("#00000029")).toEqual(["#00000029"]);
    expect(colourLiterals("white")).toEqual(["white"]);
    [
      "hwb(194 0% 0%)",
      "lab(50% 40 59.5)",
      "lch(52% 72 50)",
      "oklab(59% 0.1 0.1)",
      "oklch(60% 0.15 50)",
      "color(display-p3 1 0.5 0)",
      "color-mix(in srgb, red 40%, blue)",
    ].forEach((text) => expect(colourLiterals(text)).toHaveLength(1));
    expect(colourLiterals("1px solid color-mix(in srgb, #fff 40%, blue)")).toEqual([
      "color-mix(in srgb, #fff 40%, blue)",
    ]);
    expect(colourLiterals("linear-gradient(to right, #f1f1f1, #ffffff)")).toEqual(["#f1f1f1", "#ffffff"]);
  });

  test("ignores everything that is not a colour", () => {
    ["16px", "none", "flex-start", "table-row", "0 0 0 2px", "capitalize", "whitespace", "white-space", "bold"].forEach(
      (text) => expect(colourLiterals(text)).toEqual([])
    );
    expect(colourLiterals(tokens.font.body)).toEqual([]);
    expect(colourLiterals(tokens.font.display)).toEqual([]);
  });
});

// The colour literals among the string leaves of `roots` that are not a token's own string.
function literalsOutsideTokens(...roots) {
  const allowed = new Set(stringLeaves(tokens));
  return roots
    .flatMap((root) => stringLeaves(root))
    .filter((leaf) => colourLiterals(leaf).length > 0 && !allowed.has(leaf));
}

describe("the theme draws every colour from tokens (3a-2b.1)", () => {
  test("no colour literal outside tokens, as the theme resolves", () => {
    expect(stringLeaves([themeOptions, tableComponents, theme.typography.lightText]).length).toBeGreaterThan(100);
    expect(literalsOutsideTokens(themeOptions, tableComponents, theme.typography.lightText)).toEqual([]);
  });

  test("the scan fails on a literal in an override, in either theme file's shape", () => {
    const bad = {
      ...themeOptions,
      components: { ...themeOptions.components, MuiMenu: { styleOverrides: { list: { color: "#123456" } } } },
    };
    expect(literalsOutsideTokens(bad)).toEqual(["#123456"]);
    expect(literalsOutsideTokens({ MuiPaper: { styleOverrides: { root: { border: "1px solid lab(50% 10 10)" } } } })).toEqual([
      "1px solid lab(50% 10 10)",
    ]);
    expect(literalsOutsideTokens({ MuiPaper: { styleOverrides: { root: { color: tokens.color.ink } } } })).toEqual([]);
  });

  // The same rule on the source, so a literal that happens to equal a token value (a pasted "#FFFFFF") fails too.
  test.each(["theme.js", "tableTheme.js"])("%s has no colour literal in a string", (file) => {
    const source = fs
      .readFileSync(path.resolve(__dirname, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    const strings = source.match(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g) || [];
    expect(strings.length).toBeGreaterThan(5); // the scan reads strings at all
    expect(strings.filter((text) => colourLiterals(text).length > 0)).toEqual([]);
  });
});
