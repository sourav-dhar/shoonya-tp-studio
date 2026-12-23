import { Box, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";
import { LANGUAGES } from "./landingData";
import { formatCount } from "./LanguagePlot";

// The task types and data below are the confirmed facts in PRODUCT.md; the
// counts are read from landingData (the real Kokborok figures), never typed here.
const TASKS = [
  { lead: "Question-answer pairs", text: "reviewed and edited" },
  { lead: "Summaries", text: "edited" },
  { lead: "Translation pairs", text: "collected and checked" },
  {
    lead: "Text audit",
    text: "flags mixed scripts, digits and junk glyphs",
  },
];

const kokborok = LANGUAGES.find((language) => language.code === "trp");

const column = {
  borderTop: `2px solid ${tokens.color.ochre}`,
  paddingTop: tokens.space(2),
};

/**
 * What the platform does and what it has produced, for researchers and funders.
 * Uses only the confirmed task types and the real Kokborok counts.
 */
export default function PlatformSection() {
  return (
    <Box
      component="section"
      aria-labelledby="platform-heading"
      sx={{
        position: "relative",
        zIndex: 1,
        color: tokens.color.paper,
        paddingTop: { xs: tokens.space(4), md: tokens.space(6) },
        paddingBottom: { xs: tokens.space(6), md: tokens.space(10) },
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
        <Typography
          id="platform-heading"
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
          What the platform does
        </Typography>
        <Box
          sx={{
            marginTop: { xs: tokens.space(4), md: tokens.space(6) },
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)" },
            columnGap: tokens.space(8),
            rowGap: tokens.space(4),
          }}
        >
          <Box sx={column}>
            <Typography sx={{ fontSize: "1.0625rem", lineHeight: 1.5, maxWidth: "46ch" }}>
              Invited annotators can review, edit and verify text in Bengali as
              Tripura speaks it and in the other languages of Tripura, in four
              kinds of task.
            </Typography>
            <Box
              component="ul"
              sx={{
                margin: 0,
                marginTop: tokens.space(2),
                padding: 0,
                listStyle: "none",
                display: "grid",
                gap: tokens.space(1),
              }}
            >
              {TASKS.map((task) => (
                <li key={task.lead}>
                  <Box
                    component="span"
                    sx={{ fontWeight: 700, color: tokens.color.white }}
                  >
                    {task.lead}
                  </Box>
                  {": "}
                  {task.text}
                </li>
              ))}
            </Box>
          </Box>
          <Box sx={column}>
            <Typography sx={{ fontSize: "1.0625rem", lineHeight: 1.5, maxWidth: "46ch" }}>
              The data produced so far is all in Kokborok.
            </Typography>
            <Box
              component="ul"
              sx={{
                margin: 0,
                marginTop: tokens.space(2),
                padding: 0,
                listStyle: "none",
                display: "grid",
                gap: tokens.space(1),
              }}
            >
              {kokborok.datasets.map((dataset) => (
                <li key={dataset.label}>
                  {dataset.label}:{" "}
                  <Box
                    component="strong"
                    className="tabular"
                    sx={{ color: tokens.color.white, fontSize: "1.25rem" }}
                  >
                    {formatCount(dataset.count)}
                  </Box>
                </li>
              ))}
            </Box>
            <Typography sx={{ marginTop: tokens.space(2), maxWidth: "46ch" }}>
              Every other language, and every Bengali dialect, is waiting for
              its first annotators.
            </Typography>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
