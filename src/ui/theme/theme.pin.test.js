// 3a-2b.1 changes how the theme files are written (dead and duplicate keys deleted, colour literals moved into
// tokens) and nothing a person can see. This pins what the theme resolves to and the CSS its overrides produce, on
// the unchanged code, so the clean-up has to leave both exactly as they are.
//
// Two views of the same thing:
// 1. the resolved theme objects (`theme`, `tableTheme`), reduced to what MUI can read: components without
//    `styleOverrides`/`defaultProps`/`variants` (the v4-shaped copies of the duplicate keys) and the slots no MUI 5
//    component has (`MuiButton.label`, `MuiTab.wrapper`, `MUIDataTablePagination`, `MuiGrid`) are not part of the pin;
// 2. the CSS that a gallery of the components actually renders under each theme (src/test-utils/themeGallery.js).
//    A dead key cannot change this, a live one does, which is what makes the "dead stays dead" claim a test.
// Equal colours are compared by value: "white", "#fff" and "#FFFFFF" are one colour (normaliseColours).
import theme from "./theme";
import tableTheme from "./tableTheme";
import {
  DEFAULT_THEME,
  dataTableCss,
  galleryCss,
  linesNotIn,
  normaliseColours,
  overlayCss,
  tssCss,
} from "../../test-utils/themeGallery";

const THEME_KEYS = ["styleOverrides", "defaultProps", "variants"];
const DEAD_SLOTS = { MuiButton: ["label"], MuiTab: ["wrapper"] };
const DEAD_COMPONENTS = ["MUIDataTablePagination", "MuiGrid"];

function liveComponents(components) {
  const live = {};
  Object.entries(components).forEach(([name, definition]) => {
    if (DEAD_COMPONENTS.includes(name)) return;
    const kept = Object.fromEntries(Object.entries(definition).filter(([key]) => THEME_KEYS.includes(key)));
    if (Object.keys(kept).length === 0) return;
    (DEAD_SLOTS[name] || []).forEach((slot) => delete kept.styleOverrides[slot]);
    live[name] = kept;
  });
  return live;
}

function resolved(t) {
  const view = {
    palette: t.palette,
    typography: t.typography,
    shape: t.shape,
    breakpoints: t.breakpoints.values,
    spacing: t.spacing(1),
    container: t.container,
    components: liveComponents(JSON.parse(JSON.stringify(t.components))),
  };
  return JSON.parse(normaliseColours(JSON.stringify(view)));
}

describe("the resolved theme (3a-2b.1: no visible change)", () => {
  test("theme", () => {
    expect(resolved(theme)).toMatchSnapshot();
  });

  test("tableTheme", () => {
    expect(resolved(tableTheme)).toMatchSnapshot();
  });
});

describe("the CSS the theme renders (3a-2b.1: no visible change)", () => {
  // Each snapshot holds the rules the app's theme adds or changes against MUI's default theme; tableTheme's are shown
  // as the difference to the global theme's.
  test.each([
    ["a gallery of buttons, tabs, tables, paper, app bar, fields and type", galleryCss],
    ["dialog, menu and popover", overlayCss],
  ])("%s", (_name, cssOf) => {
    const base = cssOf(DEFAULT_THEME);
    const global = cssOf(theme);
    const table = cssOf(tableTheme);
    expect({
      theme: linesNotIn(global, base),
      onlyInTableTheme: linesNotIn(table, global),
      onlyInTheme: linesNotIn(global, table),
    }).toMatchSnapshot();
  });

  // mui-datatables reads `theme.components.MUIDataTable*.styleOverrides`: the global theme's blocks are the dead,
  // v4-shaped copies (no 674 px table, no hidden filter chips, no capitalised cells); tableTheme's filter panel is live.
  test("a data table with its filter panel open", () => {
    const base = dataTableCss(DEFAULT_THEME);
    const baseTss = tssCss();
    const global = dataTableCss(theme);
    const globalTss = tssCss();
    const table = dataTableCss(tableTheme);
    const tableTss = tssCss();
    expect({
      theme: linesNotIn(global, base),
      themeTss: linesNotIn(globalTss, baseTss),
      onlyInTableTheme: linesNotIn(table, global),
      onlyInTableThemeTss: linesNotIn(tableTss, globalTss),
    }).toMatchSnapshot();

    const all = [...global, ...table, ...tableTss].join("\n");
    expect(all).not.toMatch(/min-height:\s*(674|560)px/);
    expect(all).not.toMatch(/text-transform:\s*capitalize/);
    expect(all).not.toMatch(/MUIDataTableFilterList-chip\{[^}]*display:\s*none/);
  });
});
