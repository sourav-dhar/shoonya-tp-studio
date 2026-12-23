import { useEffect, useRef, useState } from "react";
import { Box, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";
import LanguageDetail from "./LanguageDetail";

// The slot's measured height, published on the section that holds its plots.
const SLOT_HEIGHT_VAR = "--detail-slot-height";

// Space kept clear above a focused plot: the sticky slot's top offset, its
// measured height and some air.
export const PLOT_SCROLL_CLEARANCE = {
  "& [data-plot-code]": {
    scrollMarginTop: `calc(var(${SLOT_HEIGHT_VAR}, 140px) + ${tokens.space(3)})`,
  },
};

/** Which plot of one group is open, and whether the visitor has pressed one. */
export function useSelection(initialCode = null) {
  const [selectedCode, setSelectedCode] = useState(initialCode);
  // A default detail is shown on page load without taking focus; once the
  // visitor has pressed a plot, opening the detail moves focus into it.
  const [interacted, setInteracted] = useState(false);
  return {
    selectedCode,
    interacted,
    // Pressing the selected plot again closes its detail, as aria-pressed implies.
    select: (code) => {
      setInteracted(true);
      setSelectedCode((current) => (current === code ? null : code));
    },
    close: () => setSelectedCode(null),
  };
}

/**
 * One slot for the detail of a group of plots, always rendered. Every entry's
 * detail is also laid out, invisibly, in the same grid cell, so the slot is as
 * tall as the tallest one at any text size: opening, switching or closing never
 * moves anything below it and no text spills out. It stays pinned in view while
 * plots further down are pressed. `containerRef` is the section that holds the
 * plots; it receives the slot's height (see PLOT_SCROLL_CLEARANCE).
 */
export default function DetailSlot({
  languages,
  selection,
  hint,
  containerRef,
  sx,
}) {
  const slotRef = useRef(null);
  const selected = languages.find(
    (language) => language.code === selection.selectedCode
  );

  // The variable follows the slot as text size or width change its height.
  useEffect(() => {
    const container = containerRef.current;
    const slot = slotRef.current;
    if (!container || !slot || typeof ResizeObserver === "undefined")
      return undefined;
    const publish = () =>
      container.style.setProperty(SLOT_HEIGHT_VAR, `${slot.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(slot);
    return () => observer.disconnect();
  }, [containerRef]);

  return (
    <Box
      ref={slotRef}
      data-detail-slot=""
      sx={{
        position: "sticky",
        top: tokens.space(1),
        zIndex: 2,
        display: "grid",
        borderRadius: tokens.radius.sm,
        // A single soft shadow, only where the slot pins over plots scrolling
        // beneath it (the stacked layouts).
        boxShadow: "0 8px 20px rgba(0, 0, 0, 0.3)",
        "& > *": { gridArea: "1 / 1", boxSizing: "border-box" },
        ...sx,
      }}
    >
      {languages.map((language) => (
        <Box
          key={language.code}
          aria-hidden="true"
          sx={{ visibility: "hidden", pointerEvents: "none" }}
        >
          <LanguageDetail
            language={language}
            onClose={() => {}}
            autoFocus={false}
          />
        </Box>
      ))}
      {selected ? (
        <LanguageDetail
          language={selected}
          onClose={selection.close}
          autoFocus={selection.interacted}
        />
      ) : (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            padding: tokens.space(1.5),
            border: `1px dashed ${tokens.color.contour}`,
            borderRadius: tokens.radius.sm,
            background: tokens.color.forestDeep,
            color: tokens.color.paper,
          }}
        >
          <Typography sx={{ fontSize: "1rem" }}>{hint}</Typography>
        </Box>
      )}
    </Box>
  );
}
