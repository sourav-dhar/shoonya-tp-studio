import { ButtonBase } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import tokens from "../../../theme/tokens";
import { isFilled, totalItems } from "./landingData";
import useReducedMotion from "./useReducedMotion";

// Abstract hand-authored plots on a 100 x 100 sheet. They make no geographic
// claim; the page picks one by index so neighbouring plots never look alike.
const SHAPES = [
  "M18 30 C26 10 54 6 72 16 C90 26 96 50 86 70 C76 90 44 96 26 82 C8 68 10 46 18 30 Z",
  "M12 44 C14 22 38 10 58 14 C78 18 92 34 90 56 C88 78 66 92 44 88 C24 84 10 66 12 44 Z",
  "M24 18 C44 6 76 12 88 34 C98 54 82 66 78 80 C70 94 40 92 24 78 C8 64 6 30 24 18 Z",
  "M30 10 C54 4 84 18 92 42 C98 62 76 74 66 88 C50 98 26 90 14 72 C4 54 12 22 30 10 Z",
  "M10 36 C20 16 46 8 66 14 C86 20 96 42 88 62 C80 82 58 94 36 88 C16 82 4 54 10 36 Z",
  "M20 14 C40 8 70 8 86 26 C98 42 90 62 80 74 C68 90 40 96 22 84 C6 72 6 30 20 14 Z",
  "M14 26 C30 8 62 6 80 20 C96 34 94 58 82 74 C70 90 38 94 22 80 C6 66 4 42 14 26 Z",
  "M26 12 C50 2 80 14 90 38 C98 58 84 70 70 82 C54 96 30 92 16 76 C2 58 8 22 26 12 Z",
  "M8 40 C12 20 36 8 58 10 C80 12 94 30 92 52 C90 74 70 92 46 90 C22 88 6 62 8 40 Z",
  "M22 20 C42 6 72 10 86 30 C98 48 90 68 76 80 C62 94 36 94 22 78 C8 62 8 32 22 20 Z",
  "M16 34 C22 14 50 6 70 14 C90 22 98 46 86 66 C74 86 50 98 30 86 C10 74 10 48 16 34 Z",
  "M28 8 C52 4 80 16 90 40 C98 60 80 72 68 86 C52 98 28 92 14 74 C2 56 10 20 28 8 Z",
  "M12 28 C26 10 58 8 78 20 C96 32 94 56 84 72 C72 90 42 96 24 82 C6 68 4 42 12 28 Z",
  "M20 12 C44 4 76 10 88 32 C98 52 86 68 72 82 C56 96 30 92 16 74 C4 58 6 24 20 12 Z",
];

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

export const LANG_TAG = { bengali: "bn", chakma: "ccp" };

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
      onClick={() => onSelect(language.code)}
      data-animated={filled ? String(animated) : undefined}
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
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
          d={SHAPES[index % SHAPES.length]}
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
        }}
      >
        <span
          lang={hasNative ? LANG_TAG[language.nativeScript] : "en"}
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
