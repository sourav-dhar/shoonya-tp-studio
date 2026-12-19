import theme, { themeOptions } from "./theme";
import tableTheme, { tableComponents } from "./tableTheme";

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
