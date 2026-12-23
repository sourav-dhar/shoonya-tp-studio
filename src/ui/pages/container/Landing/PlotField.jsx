import { Box } from "@mui/material";
import tokens from "../../../theme/tokens";
import LanguagePlot from "./LanguagePlot";

/**
 * A set of plots (the languages, or the Bengali dialects) as one
 * keyboard-reachable group of buttons named `label`. Escape on a focused plot
 * calls `onEscape` (to close the detail), and only then: nothing listens for
 * Escape outside the group.
 */
export default function PlotField({
  languages,
  selectedCode,
  onSelect,
  onEscape,
  label = "Languages",
  shapes,
  sx,
}) {
  return (
    <Box
      role="group"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key === "Escape" && onEscape) onEscape();
      }}
      sx={{
        display: "grid",
        // 6.5rem is 104px at the default text size. It is in rem so the columns
        // widen with larger text and the labels keep room (fewer, wider columns).
        gridTemplateColumns: "repeat(auto-fill, minmax(6.5rem, 1fr))",
        // Territories sit on the sheet with generous air; the rows are separated
        // more than the columns because each cell carries its lettering below.
        columnGap: tokens.space(1),
        rowGap: tokens.space(2.5),
        padding: 0,
        ...sx,
      }}
    >
      {languages.map((language, index) => (
        <LanguagePlot
          key={language.code}
          language={language}
          index={index}
          shapes={shapes}
          selected={language.code === selectedCode}
          onSelect={onSelect}
        />
      ))}
    </Box>
  );
}
