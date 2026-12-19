// WCAG 2.x relative luminance and contrast ratio for #RRGGBB / #RGB colours.

function parseHex(hex) {
  let h = String(hex).trim().replace(/^#/, "");
  if (h.length === 3) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(h)) {
    throw new Error(`Invalid hex colour: ${hex}`);
  }
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}

function luminance(hex) {
  const [r, g, b] = parseHex(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// The CSS colour names (CSS Color Module Level 4, without `transparent` and `currentcolor`, which are not colours of
// their own). Used by colourLiterals.
const NAMED_COLOURS = (
  "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood " +
  "cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray " +
  "darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen " +
  "darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue " +
  "firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew " +
  "hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan " +
  "lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray " +
  "lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue " +
  "mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred " +
  "midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid " +
  "palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple " +
  "rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue " +
  "slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white " +
  "whitesmoke yellow yellowgreen"
).split(" ");

const COLOUR_LITERAL = new RegExp(
  [
    "#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z])",
    "(?<![-\\w])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\\([^)]*\\)",
    "(?<![-\\w])color-mix\\((?:[^()]|\\([^)]*\\))*\\)",
    `(?<![-\\w#.])(?:${NAMED_COLOURS.join("|")})(?![-\\w(])`,
  ].join("|"),
  "gi"
);

// Every colour written out in a CSS string: `#hex`, the colour functions (`rgb`, `rgba`, `hsl`, `hsla`, `hwb`, `lab`,
// `lch`, `oklab`, `oklch`, `color`, `color-mix`) and CSS colour names. A `var(--x)` reference is not a literal. The theme
// may only hold colours through tokens (theme.test.js).
export function colourLiterals(value) {
  return String(value).match(COLOUR_LITERAL) || [];
}
