// P13 (parked item): typography is frozen in phase 3. This pins every font property the theme sets, on the created
// theme, so a later card that moves a family, size, weight, line height or letter spacing fails here and has to say so.
// Colours are not in the snapshot (3a-2b changes body2 and caption colours on purpose).
import theme from "./theme";
import tableTheme from "./tableTheme";
import { tokens } from "./tokens";

const FONT_KEYS = ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing"];
const VARIANTS = ["h1", "h2", "h3", "h4", "h5", "h6", "body1", "body2", "caption", "subtitle1", "subtitle2", "lightText"];

const pick = (object, keys) =>
  Object.fromEntries(keys.filter((key) => object[key] !== undefined).map((key) => [key, object[key]]));

const fontOf = (style) => {
  const media = Object.fromEntries(
    Object.entries(style)
      .filter(([key, rule]) => key.startsWith("@media") && rule.fontSize !== undefined)
      .map(([key, rule]) => [key, rule.fontSize])
  );
  return { ...pick(style, FONT_KEYS), ...(Object.keys(media).length ? { media } : {}) };
};

describe("typography is frozen (P13)", () => {
  test("every typography variant and every live component font rule", () => {
    const o = theme.components;
    const snapshot = {
      variants: Object.fromEntries(VARIANTS.map((variant) => [variant, fontOf(theme.typography[variant])])),
      base: pick(theme.typography, ["fontFamily", "fontWeight", "fontSize", "htmlFontSize"]),
      MuiTab: {
        root: fontOf(o.MuiTab.styleOverrides.root),
        selectedInherit: o.MuiTab.styleOverrides.textColorInherit["&.Mui-selected"].fontWeight,
      },
      MuiMenuItem: fontOf(o.MuiMenuItem.styleOverrides.root),
      MuiList: pick(o.MuiList.styleOverrides.root, FONT_KEYS),
      MuiFormControlLabel: fontOf(o.MuiFormControlLabel.styleOverrides.label),
      MuiSelect: fontOf(o.MuiSelect.styleOverrides.select),
      MuiInputLabelSmall: fontOf(o.MuiInputLabel.styleOverrides.sizeSmall),
      MuiAutocompleteInputRoot: fontOf(o.MuiAutocomplete.styleOverrides.inputRoot),
      MuiTableCellHead: pick(o.MuiTableCell.styleOverrides.head, ["fontWeight"]),
    };
    expect(snapshot).toMatchSnapshot();
  });

  test("the table theme keeps the filter panel on the body font", () => {
    expect(tableTheme.components.MUIDataTableFilter.styleOverrides.root.fontFamily).toBe(tokens.font.body);
  });
});
