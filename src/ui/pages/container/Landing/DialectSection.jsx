import { useRef } from "react";
import { Box, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";
import DetailSlot, { PLOT_SCROLL_CLEARANCE, useSelection } from "./DetailSlot";
import PlotField from "./PlotField";
import { DIALECTS } from "./landingData";
import { DIALECT_SHAPES } from "./plotShapes";

// Heading and detail sit beside the plots from this width, as in the hero.
const SIDE_BY_SIDE = "@media (min-width: 1024px)";

/**
 * The Bengali dialects: their own group on the sheet, below the languages of
 * Tripura and never mixed in with them. Same plots, same detail slot.
 */
export default function DialectSection() {
  const sectionRef = useRef(null);
  const selection = useSelection();

  return (
    <Box
      component="section"
      aria-labelledby="dialects-heading"
      sx={{
        position: "relative",
        zIndex: 1,
        paddingTop: { xs: tokens.space(6), md: tokens.space(10) },
      }}
    >
      <Box
        sx={{
          boxSizing: "border-box",
          maxWidth: 1360,
          marginX: "auto",
          paddingX: { xs: 2, md: 6 },
        }}
      >
        <Box
          ref={sectionRef}
          sx={{
            borderTop: `2px solid ${tokens.color.ochre}`,
            paddingTop: tokens.space(3),
            [SIDE_BY_SIDE]: {
              display: "grid",
              gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
              columnGap: tokens.space(3),
            },
          }}
        >
          {/* Stacked, this wrapper has no box, so the slot's sticky range is the
              whole section, plots included. */}
          <Box
            sx={{
              display: "contents",
              [SIDE_BY_SIDE]: { display: "block", gridColumn: "1 / span 5" },
            }}
          >
            <Typography
              id="dialects-heading"
              component="h2"
              sx={{
                fontFamily: tokens.font.display,
                fontWeight: 700,
                fontSize: { xs: "1.75rem", md: "2.25rem" },
                letterSpacing: "-0.01em",
                lineHeight: 1.1,
                color: tokens.color.white,
              }}
            >
              Bengali dialects
            </Typography>
            <Typography
              sx={{
                marginTop: tokens.space(2),
                marginBottom: tokens.space(3),
                maxWidth: "46ch",
                fontSize: "1.0625rem",
                lineHeight: 1.5,
                color: tokens.color.paper,
              }}
            >
              Seven dialects of Bengali, written in Bengali script. The work is
              to convert standard written Bengali into each of them.
            </Typography>
            <DetailSlot
              languages={DIALECTS}
              selection={selection}
              hint="Press a dialect to see its data."
              containerRef={sectionRef}
              sx={{
                maxWidth: "32rem",
                marginBottom: tokens.space(3),
                [SIDE_BY_SIDE]: { marginBottom: 0, boxShadow: "none" },
              }}
            />
          </Box>
          <Box
            sx={{
              ...PLOT_SCROLL_CLEARANCE,
              [SIDE_BY_SIDE]: { gridColumn: "6 / span 7" },
            }}
          >
            <PlotField
              label="Bengali dialects"
              languages={DIALECTS}
              shapes={DIALECT_SHAPES}
              selectedCode={selection.selectedCode}
              onSelect={selection.select}
              onEscape={selection.close}
              sx={{
                // Wide enough for "Chittagonian"; capped so the seven break
                // into two balanced rows rather than six and one.
                gridTemplateColumns: "repeat(auto-fill, minmax(7.5rem, 1fr))",
                maxWidth: "38rem",
                // A wide cell does not grow the parcel past a language's size.
                "& .plot-sheet": { maxWidth: "5.5rem" },
              }}
            />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
