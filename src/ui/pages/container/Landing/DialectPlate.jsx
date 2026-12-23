import { useRef } from "react";
import { Box, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";
import DetailSlot, { PLOT_SCROLL_CLEARANCE, useSelection } from "./DetailSlot";
import PlotField from "./PlotField";
import { DIALECTS } from "./landingData";
import { DIALECT_SHAPES } from "./plotShapes";

// The detail sits beside the heading from this width; narrower, it follows the
// text and stays pinned in view while the plots scroll under it.
const DETAIL_BESIDE = "@media (min-width: 1280px)";
// The viewport widths at which the plate is at least 632px, room for five cells
// in one row: stacked from 672px, then side by side again from 1220px.
const ONE_ROW = "@media (min-width: 672px) and (max-width: 1023px), (min-width: 1220px)";

/**
 * Bengali as Tripura speaks it: the second plate of the hero, facing the other
 * languages (under the headline and Join, so it is also first in reading order).
 * Its dialects are the plots; same plots, same detail slot.
 */
export default function DialectPlate({ sx }) {
  const plateRef = useRef(null);
  const selection = useSelection("bn-x-agartala");

  return (
    <Box
      ref={plateRef}
      component="section"
      aria-labelledby="dialects-heading"
      sx={{
        borderTop: `2px solid ${tokens.color.ochre}`,
        paddingTop: tokens.space(2),
        [DETAIL_BESIDE]: {
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
          columnGap: tokens.space(3),
          alignItems: "start",
        },
        ...sx,
      }}
    >
      <Box sx={{ marginBottom: tokens.space(2) }}>
        <Typography
          id="dialects-heading"
          component="h2"
          sx={{
            fontFamily: tokens.font.display,
            fontWeight: 700,
            fontSize: "1.75rem",
            lineHeight: 1.1,
            letterSpacing: "-0.01em",
            color: tokens.color.white,
            textWrap: "balance",
          }}
        >
          Bengali, as Tripura speaks it
        </Typography>
        <Typography
          sx={{
            marginTop: tokens.space(1),
            maxWidth: "46ch",
            fontSize: "0.9375rem",
            lineHeight: 1.5,
            color: tokens.color.paper,
          }}
        >
          Five dialects, written in Bengali script. The work is to convert
          standard written Bengali into each of them.
        </Typography>
      </Box>
      <DetailSlot
        languages={DIALECTS}
        selection={selection}
        hint="Press a dialect to see where it stands."
        containerRef={plateRef}
        sx={{
          maxWidth: "32rem",
          marginBottom: tokens.space(2),
          [DETAIL_BESIDE]: { boxShadow: "none" },
        }}
      />
      <Box sx={{ ...PLOT_SCROLL_CLEARANCE, gridColumn: "1 / -1" }}>
        <PlotField
          label="Bengali dialects"
          languages={DIALECTS}
          shapes={DIALECT_SHAPES}
          selectedCode={selection.selectedCode}
          onSelect={selection.select}
          onEscape={selection.close}
          sx={{
            // Cells wide enough for "Chittagonian". Short of one row of five,
            // the cap gives three and two rather than four and one.
            gridTemplateColumns: "repeat(auto-fill, minmax(7.5rem, 1fr))",
            maxWidth: "26rem",
            // auto-fit: larger text still breaks the row rather than the names.
            [ONE_ROW]: {
              gridTemplateColumns: "repeat(auto-fit, minmax(7.5rem, 1fr))",
              maxWidth: "none",
            },
            rowGap: tokens.space(1.5),
            // A wide cell does not grow the parcel past a language's size.
            "& .plot-sheet": { maxWidth: "5.5rem" },
          }}
        />
      </Box>
    </Box>
  );
}
