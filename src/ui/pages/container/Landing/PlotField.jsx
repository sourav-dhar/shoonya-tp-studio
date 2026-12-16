import { Box } from "@mui/material";
import tokens from "../../../theme/tokens";
import LanguagePlot from "./LanguagePlot";

/** The 14 language plots as one keyboard-reachable group of buttons. */
export default function PlotField({ languages, selectedCode, onSelect }) {
  return (
    <Box
      role="group"
      aria-label="Languages"
      sx={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))",
        gap: tokens.space(1.5),
        padding: tokens.space(1),
      }}
    >
      {languages.map((language, index) => (
        <LanguagePlot
          key={language.code}
          language={language}
          index={index}
          selected={language.code === selectedCode}
          onSelect={onSelect}
        />
      ))}
    </Box>
  );
}
