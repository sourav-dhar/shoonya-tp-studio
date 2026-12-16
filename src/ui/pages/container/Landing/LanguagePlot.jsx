import { ButtonBase } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import tokens from "../../../theme/tokens";
import { isFilled, totalItems } from "./landingData";
import useReducedMotion from "./useReducedMotion";
import { SHAPES } from "./plotShapes";

// Contrast: label text sits on a paper chip (ink on paper) and the plot shapes
// are graphics on deep forest; all three pairs are declared in tokens.pairs.
const PLOT_PALETTE = {
  filled: tokens.color.vermilion,
  empty: tokens.color.water,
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
    : `${language.name}, no data yet`;

export default function LanguagePlot({ language, selected, onSelect, index = 0 }) {
  const reducedMotion = useReducedMotion();
  const filled = isFilled(language);
  const animated = !reducedMotion;
  const hasNative = Boolean(language.nativeName);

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
      data-animated={filled ? String(animated) : undefined}
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        // Let the button shrink to its grid track so long words wrap inside the chip.
        minWidth: 0,
        gap: tokens.space(0.5),
        padding: tokens.space(0.5),
        borderRadius: tokens.radius.sm,
        textAlign: "left",
        color: tokens.color.ink,
        font: "inherit",
        "& .plot-sheet": {
          transform: selected ? "translateY(-4px)" : "none",
          ...(animated && {
            transition: `transform ${tokens.motion.base} ease-out`,
          }),
        },
        "&:hover .plot-sheet, &.Mui-focusVisible .plot-sheet": {
          transform: "translateY(-4px)",
        },
        "& .plot-fill": {
          ...(filled &&
            animated && {
              transformBox: "fill-box",
              transformOrigin: "50% 100%",
              animation: `${fillIn} ${tokens.motion.base} ease-out both`,
            }),
        },
      }}
    >
      <svg
        className="plot-sheet"
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
        style={{ width: "100%", height: "auto", display: "block", overflow: "visible" }}
      >
        <path
          className="plot-fill"
          d={SHAPES[index % SHAPES.length]}
          fill={filled ? PLOT_PALETTE.filled : PLOT_PALETTE.empty}
          stroke={selected ? tokens.color.ochre : tokens.color.contour}
          strokeWidth={selected ? 4 : 2}
          strokeLinejoin="round"
        />
        <path
          d={SHAPES[index % SHAPES.length].split(/(?=M)/)[0]}
          transform="translate(50 50) scale(0.62) translate(-50 -50)"
          fill="none"
          stroke={filled ? tokens.color.paper : tokens.color.contour}
          strokeWidth="1.5"
          strokeDasharray={filled ? undefined : "3 3"}
          opacity={filled ? 0.7 : 1}
        />
      </svg>
      <span
        aria-hidden="true"
        style={{
          display: "block",
          background: tokens.color.paper,
          color: tokens.color.ink,
          borderRadius: tokens.radius.sm,
          padding: `${tokens.space(0.5)} ${tokens.space(1)}`,
          lineHeight: 1.25,
          fontFamily: tokens.font.label,
          // At large text sizes a long name (Bishnupriya) must wrap inside its
          // chip rather than run past it: no effect at the default size.
          minWidth: 0,
          overflowWrap: "anywhere",
        }}
      >
        <span
          lang={languageTag(language)}
          style={{ display: "block", fontWeight: 700, fontSize: "1rem" }}
        >
          {hasNative ? language.nativeName : language.name}
        </span>
        {hasNative && (
          <span lang="en" style={{ display: "block", fontSize: "0.8125rem" }}>
            {language.name}
          </span>
        )}
        <span style={{ display: "block", fontSize: "0.8125rem" }}>
          {filled ? `${formatCount(totalItems(language))} items` : "No data yet"}
        </span>
      </span>
    </ButtonBase>
  );
}
