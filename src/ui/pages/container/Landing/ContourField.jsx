import { Box } from "@mui/material";
import tokens from "../../../theme/tokens";

// Terrain contours: two summits (upper left, lower right) with nested irregular
// rings, and two broad rings that wrap both. Each ring has its own centre and
// outline, so the field reads as relief, not a bullseye. Hand-authored; abstract.
const RINGS = [
  "M39 43 C39 44 38 44 38 45 C37 45 36 45 35 45 C34 44 33 44 32 44 C31 43 31 42 30 42 C29 41 29 40 29 39 C28 39 29 38 29 37 C29 37 30 36 31 36 C31 35 32 35 33 35 C34 35 35 36 36 36 C37 37 38 38 38 38 C39 39 39 40 39 40 C39 41 40 42 39 43Z",
  "M46 49 C45 50 43 51 41 51 C40 51 38 51 36 50 C34 50 32 49 31 48 C29 47 28 45 27 44 C26 42 25 40 25 39 C25 37 25 36 26 35 C27 33 28 32 30 31 C31 31 33 31 35 31 C37 32 39 34 40 35 C42 36 43 37 44 39 C45 40 46 42 46 44 C46 45 47 47 46 49Z",
  "M52 56 C50 57 47 57 44 58 C41 58 39 58 36 57 C33 56 30 54 28 52 C26 50 24 47 23 45 C22 42 20 39 20 37 C20 34 22 31 23 29 C25 28 27 26 30 26 C32 25 36 27 38 28 C41 29 43 32 45 33 C48 35 51 37 52 40 C54 42 55 46 55 48 C54 51 54 54 52 56Z",
  "M56 63 C53 65 49 65 46 65 C42 65 38 65 35 63 C31 62 27 59 25 56 C22 52 20 48 19 45 C17 41 15 36 16 32 C16 29 19 25 22 24 C24 22 28 21 32 21 C35 21 39 24 42 26 C46 27 49 29 52 32 C55 35 60 39 61 43 C63 46 62 51 61 55 C60 58 58 61 56 63Z",
  "M58 71 C55 73 50 74 46 73 C41 73 36 72 32 69 C28 67 24 62 21 58 C18 53 15 48 14 43 C12 38 11 31 13 27 C14 23 19 20 23 19 C27 17 31 17 35 17 C39 18 44 20 48 22 C52 24 58 27 61 31 C65 35 68 42 69 47 C69 52 67 57 66 61 C64 65 61 69 58 71Z",
  "M85 74 C85 75 85 76 85 77 C85 78 84 78 84 79 C84 80 83 80 83 80 C82 81 82 80 81 80 C80 80 80 80 79 80 C78 79 78 78 78 77 C77 77 77 76 77 75 C77 74 78 74 78 73 C78 73 79 72 79 72 C80 72 80 71 81 71 C82 71 82 72 83 72 C84 73 84 74 85 74Z",
  "M87 73 C87 75 87 76 87 78 C87 79 86 81 86 82 C85 83 84 84 83 84 C81 85 80 84 79 84 C78 84 76 83 75 82 C74 81 73 79 73 77 C72 76 72 74 73 73 C73 71 74 70 75 69 C75 68 76 67 77 66 C78 66 80 65 81 65 C82 66 84 67 85 69 C85 70 86 72 87 73Z",
  "M90 72 C90 75 90 77 90 80 C89 82 88 85 87 86 C86 88 84 89 82 89 C80 90 77 90 75 90 C73 89 71 87 69 85 C68 83 68 79 68 77 C67 74 68 71 68 69 C69 67 70 65 71 63 C72 61 73 59 75 58 C77 57 80 58 82 59 C84 60 85 63 87 65 C88 67 89 70 90 72Z",
  "M115 80 C113 88 104 95 96 99 C88 103 77 102 67 102 C58 102 48 102 39 99 C30 96 22 90 15 83 C9 77 1 70 -2 62 C-4 54 -3 46 -0 38 C2 31 6 22 12 17 C19 12 30 8 39 8 C48 8 59 15 68 19 C77 23 85 28 91 34 C98 39 103 46 107 54 C111 62 117 73 115 80Z",
  "M128 73 C126 83 117 91 109 99 C101 106 92 114 80 118 C69 121 55 121 41 120 C28 118 12 115 1 108 C-9 100 -18 87 -20 76 C-22 66 -14 55 -11 45 C-8 35 -7 25 -1 17 C6 9 16 2 27 -3 C39 -7 55 -12 68 -9 C80 -7 94 3 103 12 C112 20 117 31 121 42 C126 52 131 64 128 73Z",
];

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
      {RINGS.map((d, i) => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke={tokens.color.contour}
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
          // Inner rings are brighter, outer ones fade, like index and intermediate contours.
          opacity={i < 5 || (i >= 5 && i < 8) ? 0.7 : 0.4}
        />
      ))}
    </Box>
  );
}
