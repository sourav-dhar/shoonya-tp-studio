import { ButtonBase } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import tokens from "../../../theme/tokens";
import { OPEN_CHIP, isFilled, totalItems } from "./landingData";
import useReducedMotion from "./useReducedMotion";
import { SHAPES } from "./plotShapes";

// A plot is a territory drawn straight on the forest sheet; its name is lettering
// below it. Contrast pairs (all in tokens.pairs): paper lettering on forest;
// water tint and the contour outline of an empty territory on forest; a filled
// territory is vermilion bounded by an ochre outline (vermilion alone is 2.7:1 on
// forest); a pressed territory gets a paper outline.
const FILL = {
  data: tokens.color.vermilion,
  open: tokens.color.water,
  // What an empty territory fills with when it is pressed: ochre, "open for you".
  invited: tokens.color.ochre,
};

const fillIn = keyframes`
  from { transform: scaleY(0.2); opacity: 0.4; }
  to { transform: scaleY(1); opacity: 1; }
`;

// BCP 47 tag by language (ISO 639-3 code) plus the script its native name is
// written in, so Kokborok is "trp-Beng", not Bengali ("bn").
const SCRIPT_SUBTAG = { bengali: "Beng", chakma: "Cakm" };

export const languageTag = (language) =>
  language.nativeName ? `${language.code}-${SCRIPT_SUBTAG[language.nativeScript]}` : "en";

export const formatCount = (n) => n.toLocaleString("en-US");

export const plotLabel = (language) =>
  isFilled(language)
    ? `${language.name}, ${formatCount(totalItems(language))} items`
    : `${language.name}, open for the first annotators`;

// The state of the territory, readable from tests and styles: filled with data,
// pressed while empty ("invited"), or plain open water.
export const territoryState = (language, selected) => {
  if (isFilled(language) || language.featured) return "data";
  return selected ? "invited" : "open";
};

const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";

export default function LanguagePlot({
  language,
  selected,
  onSelect,
  index = 0,
  shapes = SHAPES,
}) {
  const reducedMotion = useReducedMotion();
  const filled = isFilled(language);
  const animated = !reducedMotion;
  const hasNative = Boolean(language.nativeName);
  const territory = territoryState(language, selected);
  const shape = shapes[index % shapes.length];

  return (
    <ButtonBase
      type="button"
      aria-pressed={selected}
      aria-label={plotLabel(language)}
      onClick={(event) => {
        // Safari and Firefox on macOS do not focus a button on click; focus it so
        // the detail panel can hand focus back to the plot.
        event.currentTarget.focus();
        onSelect(language.code);
      }}
      data-plot-code={language.code}
      data-animated={String(animated)}
      data-lifted={String(selected)}
      data-territory={territory}
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        // Let the button shrink to its grid track so long words wrap inside it.
        minWidth: 0,
        gap: tokens.space(0.5),
        padding: tokens.space(0.5),
        borderRadius: tokens.radius.sm,
        textAlign: "center",
        color: tokens.color.white,
        font: "inherit",
        "& .plot-sheet": {
          // At rest the sheet lies flat with a small contact shadow.
          transform: "none",
          filter: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.3))",
          ...(animated && {
            transition: `transform ${tokens.motion.base} ${EASE_OUT}, filter ${tokens.motion.base} ${EASE_OUT}`,
          }),
        },
        "&:hover .plot-sheet, &.Mui-focusVisible .plot-sheet": {
          transform: "translateY(-3px)",
          filter: "drop-shadow(0 6px 5px rgba(0, 0, 0, 0.35))",
        },
        // Pressing lifts the sheet: it rises, grows a little and its shadow
        // gains offset and blur. With reduced motion this is an instant change.
        '&[data-lifted="true"] .plot-sheet': {
          transform: "translateY(-6px) scale(1.08)",
          filter: "drop-shadow(0 14px 10px rgba(0, 0, 0, 0.55))",
        },
        "& .plot-fill": {
          transformBox: "fill-box",
          transformOrigin: "50% 100%",
          ...(animated && {
            transition: `fill ${tokens.motion.base} ${EASE_OUT}`,
          }),
        },
        // ...and the territory fills: it rises from the bottom edge into its state.
        ...(animated && {
          '&[data-lifted="true"] .plot-fill': {
            animation: `${fillIn} ${tokens.motion.base} ${EASE_OUT} both`,
          },
        }),
      }}
    >
      <svg
        className="plot-sheet"
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
        style={{
          width: "72%",
          height: "auto",
          display: "block",
          overflow: "visible",
        }}
      >
        <path
          className="plot-fill"
          d={shape}
          style={{ fill: FILL[territory] }}
          stroke={
            selected
              ? tokens.color.paper
              : filled
                ? tokens.color.ochre
                : tokens.color.contour
          }
          strokeWidth={selected ? 3.5 : 2.5}
          strokeLinejoin="round"
        />
        <path
          d={shape.split(/(?=M)/)[0]}
          transform="translate(50 50) scale(0.62) translate(-50 -50)"
          fill="none"
          stroke={
            territory === "data"
              ? tokens.color.paper
              : territory === "invited"
                ? tokens.color.ink
                : tokens.color.contour
          }
          strokeWidth="1.5"
          strokeDasharray={territory === "data" ? undefined : "3 3"}
          opacity={territory === "data" ? 0.7 : 1}
        />
      </svg>
      <span
        aria-hidden="true"
        style={{
          display: "block",
          // Air between the territory and its lettering (a lifted sheet grows).
          marginTop: tokens.space(1),
          lineHeight: 1.2,
          fontFamily: tokens.font.label,
          color: tokens.color.paper,
          // At large text sizes a long name (Bishnupriya) must wrap inside its
          // cell rather than run past it: no effect at the default size.
          minWidth: 0,
          maxWidth: "100%",
          overflowWrap: "anywhere",
        }}
      >
        {/* Native-script names are lettered larger than the Latin ones. */}
        <span
          lang={languageTag(language)}
          style={{
            display: "block",
            fontWeight: 700,
            fontSize: hasNative ? "1.5rem" : "1.125rem",
            lineHeight: hasNative ? 1.15 : 1.25,
            color: tokens.color.white,
          }}
        >
          {hasNative ? language.nativeName : language.name}
        </span>
        {hasNative && (
          <span lang="en" style={{ display: "block", fontSize: "0.875rem" }}>
            {language.name}
          </span>
        )}
        <span
          className="tabular"
          style={{
            display: "block",
            fontSize: "0.8125rem",
            fontWeight: filled ? 400 : 600,
            color: filled ? tokens.color.paper : tokens.color.ochre,
          }}
        >
          {filled ? `${formatCount(totalItems(language))} items` : OPEN_CHIP}
        </span>
      </span>
    </ButtonBase>
  );
}
