import { Box } from "@mui/material";
import tokens from "../../../theme/tokens";

// One hand-drawn closed contour, repeated at several scales to make rings.
const RING =
  "M50 8 C66 6 84 16 90 34 C96 52 88 72 72 84 C56 96 34 94 20 80 C6 66 8 42 18 28 C26 16 38 9 50 8 Z";
const SCALES = [1.35, 1.1, 0.88, 0.68, 0.5, 0.34];

/** Decorative contour rings. Carries no information, so it is hidden from assistive tech. */
export default function ContourField() {
  return (
    <Box
      component="svg"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      sx={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
    >
      {SCALES.map((scale) => (
        <path
          key={scale}
          d={RING}
          transform={`translate(50 50) scale(${scale}) translate(-50 -50)`}
          fill="none"
          stroke={tokens.color.contour}
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
          opacity={0.35 + scale * 0.25}
        />
      ))}
    </Box>
  );
}
