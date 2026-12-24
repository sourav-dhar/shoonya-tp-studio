// Language Atlas design tokens. Single source of truth for colour, type,
// radius, spacing and motion. index.css mirrors the colour and font values as
// CSS custom properties; tokens.test.js fails if the two drift apart.

const color = {
  forest: "#0F4C3A",
  forestDeep: "#0A3629",
  // Tripura on the landing map, a step above the country around it.
  forestLift: "#17634C",
  contour: "#2FA37A",
  ochre: "#E6A532",
  vermilion: "#E4572E",
  water: "#BFE3E0",
  // A cool, pale-water-tinted light for working surfaces (auth cards, the login
  // sheet, dialogs, the detail panel) and for light text on the forest sheet. It
  // is derived from the water tint, not a warm cream: the page itself is always
  // the forest sheet.
  paper: "#E9F4F2",
  ink: "#0B1F1A",
  white: "#FFFFFF",
};

const font = {
  display:
    '"Bricolage Grotesque Variable", "Anek Bangla Variable", "Noto Sans Chakma", sans-serif',
  body: '"Roboto", "Anek Bangla Variable", "Noto Sans Chakma", sans-serif',
  label:
    '"Bricolage Grotesque Variable", "Anek Bangla Variable", "Noto Sans Chakma", sans-serif',
};

// Form-field colours. The input border is a UI component (3:1) and the
// placeholder is text (4.5:1); MUI's defaults (23% black border, 42% black
// placeholder) reach about 1.7:1 and 2.5:1 on paper. Both clear their minimum on
// paper and on white. Kept out of `color` because index.css mirrors every entry there.
// `error` is the error colour (palette.error.main: labels, messages and borders of
// fields in error). MUI's default #d32f2f is 4.48:1 on paper, just under 4.5.
const field = {
  border: "#667770",
  placeholder: "#5B6B65",
  error: "#C62828",
};

// Every foreground/background combination the landing and auth pages use.
// min is 4.5 for body text, 3 for large text, graphics and UI components.
const pairs = [
  { fg: color.white, bg: color.forest, min: 4.5, name: "White text on forest" },
  { fg: color.white, bg: color.forestDeep, min: 4.5, name: "White text on deep forest" },
  { fg: color.paper, bg: color.forest, min: 4.5, name: "Paper text on forest" },
  { fg: color.paper, bg: color.forestDeep, min: 4.5, name: "Paper text on deep forest" },
  { fg: color.ochre, bg: color.forest, min: 4.5, name: "Ochre text on forest" },
  { fg: color.ochre, bg: color.forestDeep, min: 4.5, name: "Ochre text on deep forest" },
  { fg: color.ink, bg: color.water, min: 4.5, name: "Ink text on water tint" },
  { fg: color.ink, bg: color.paper, min: 4.5, name: "Ink text on paper" },
  { fg: color.forest, bg: color.paper, min: 4.5, name: "Forest text on paper" },
  { fg: color.forest, bg: color.water, min: 4.5, name: "Forest text on water tint" },
  { fg: color.ink, bg: color.ochre, min: 4.5, name: "Ink text on ochre button" },
  { fg: color.ink, bg: color.vermilion, min: 4.5, name: "Ink text on vermilion" },
  { fg: color.contour, bg: color.forestDeep, min: 3, name: "Contour lines on deep forest (graphic)" },
  { fg: color.vermilion, bg: color.paper, min: 3, name: "Vermilion mark on paper (graphic)" },
  // The sheet is forest, where vermilion alone is 2.7:1, so a filled territory is
  // bounded by an ochre (or, once pressed, paper) outline that clears 3:1 itself.
  { fg: color.paper, bg: color.forest, min: 4.5, name: "Plot names and native-script lettering (paper) on forest" },
  { fg: color.ochre, bg: color.forest, min: 4.5, name: "Plot status lines and legend (ochre) on forest" },
  { fg: color.ochre, bg: color.forest, min: 3, name: "Filled territory outline and Join key frame (ochre) on forest (graphic)" },
  { fg: color.paper, bg: color.forest, min: 3, name: "Pressed territory outline and key frame (paper) on forest (graphic)" },
  { fg: color.contour, bg: color.forest, min: 3, name: "Empty territory outline (contour) on forest (graphic)" },
  { fg: color.water, bg: color.forest, min: 3, name: "Empty plot (water tint) on forest (graphic)" },
  { fg: color.white, bg: color.forestDeep, min: 4.5, name: "Key button label (white) on deep forest" },
  { fg: color.paper, bg: color.forestDeep, min: 3, name: "Key button frame (paper) on deep forest (UI component)" },
  { fg: color.vermilion, bg: color.forestDeep, min: 3, name: "Vermilion mark on deep forest (graphic)" },
  { fg: color.water, bg: color.forestDeep, min: 3, name: "Empty plot (water tint) on deep forest (graphic)" },
  { fg: color.ink, bg: color.paper, min: 3, name: "Focus ring (ink) on paper" },
  { fg: color.ochre, bg: color.forestDeep, min: 3, name: "Focus ring (ochre) on deep forest" },
  { fg: field.border, bg: color.paper, min: 3, name: "Input border on paper (UI component)" },
  { fg: field.border, bg: color.white, min: 3, name: "Input border on white (UI component)" },
  { fg: field.placeholder, bg: color.paper, min: 4.5, name: "Input placeholder on paper" },
  { fg: field.placeholder, bg: color.white, min: 4.5, name: "Input placeholder on white" },
  { fg: field.error, bg: color.paper, min: 4.5, name: "Error label and message on paper" },
  { fg: field.error, bg: color.paper, min: 3, name: "Error input border on paper (UI component)" },
  // The landing page's map and card.
  { fg: color.paper, bg: color.forestLift, min: 3, name: "State outline and pointer (paper) on the state (graphic)" },
  { fg: color.white, bg: color.forestLift, min: 4.5, name: "Town names (white) on the state" },
];

// Two-ring keyboard focus indicator: no single colour reaches 3:1 on both light
// and dark grounds, so an ochre outer ring (reads on forest) sits outside an
// ink inner ring (reads on paper). Shared by index.css and theme.
const focusRing = {
  outline: `2px solid ${color.ochre}`,
  outlineOffset: "2px",
  boxShadow: `0 0 0 2px ${color.ink}`,
};

// What the logged-in app's theme draws today (3a-2b.1), named so that 3a-2b.2 can replace each value on purpose.
// Every entry is exactly the string theme.js used to hold, so moving it here changes nothing a person can see. They
// are not part of the Language Atlas palette: no new code reads one, and 3a-2b.2 removes the ones it replaces.
// `#FFFFFF`, `#fff` and `white` in the theme are `color.white`: the same colour.
const legacy = {
  zebraOdd: "#D6EAF8", // table rows 1, 3, 5 (blue)
  zebraEven: "#E9F7EF", // table rows 2, 4, 6 (green)
  tableHeadImportant: "#F8F8FA !important", // MuiTableCell head fill
  paperBorderRule: "1px solid rgb(224 224 224)", // every MuiPaper's border
  appBarGradient: "linear-gradient(to right, #f1f1f1, #ffffff)",
  tabIndicator: "#FD7F23", // orange underline of the selected tab
  tabText: "#3A3A3A", // tab labels, selected or not
  caption: "#3A3A3A", // typography.caption
  body2: "#0C0F0F", // typography.body2
  black: "#000000", // palette.secondary.contrastText
  onDarkMuted: "rgb(255 255 255 / 82%)", // typography.lightText
};

export const tokens = {
  color,
  field,
  focusRing,
  font,
  legacy,
  radius: { sm: "4px", md: "12px" },
  space: (n) => `${n * 8}px`,
  motion: { fast: "120ms", base: "240ms" },
  pairs,
};

export default tokens;
