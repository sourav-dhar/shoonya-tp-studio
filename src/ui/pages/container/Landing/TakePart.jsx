import { Box } from "@mui/material";
import tokens from "../../../theme/tokens";
import { mainButton } from "./buttons";

const STEPS = [
  { title: "Get invited", text: "Sign-up is by invitation, so start by asking to join a language." },
  { title: "Pick a language", text: "Choose the language of Tripura or the Bengali dialect you know best." },
  { title: "Do your first task", text: "Label, edit or verify a piece of text in your language." },
];

const strong = { color: tokens.color.white, fontWeight: 700 };

/** Below the map: how to take part, in three steps, and the four kinds of task. */
export default function TakePart({ onJoin, wide }) {
  return (
    <Box
      component="section"
      aria-labelledby="take-part-heading"
      sx={{
        paddingTop: wide ? "112px" : tokens.space(8),
        paddingBottom: wide ? "96px" : tokens.space(8),
        color: tokens.color.paper,
      }}
    >
      <Box
        sx={{
          boxSizing: "border-box",
          maxWidth: 1360,
          marginX: "auto",
          paddingX: wide ? tokens.space(6) : tokens.space(2),
          display: "grid",
          gridTemplateColumns: wide ? "minmax(0, 25rem) minmax(0, 1fr)" : "minmax(0, 1fr)",
          gap: wide ? "48px 96px" : "36px",
          alignItems: "start",
        }}
      >
        <Box>
          <Box
            component="h2"
            id="take-part-heading"
            sx={{
              margin: 0,
              fontFamily: tokens.font.display,
              fontWeight: 700,
              fontSize: "2.25rem",
              lineHeight: 1.1,
              letterSpacing: "-0.01em",
              color: tokens.color.white,
              textWrap: "balance",
            }}
          >
            How to take part
          </Box>
          <Box component="button" type="button" onClick={onJoin} sx={{ ...mainButton, marginTop: "28px" }}>
            Join a language
          </Box>
        </Box>
        <Box
          component="ol"
          // Named and given its role: some browsers drop the role of a list without markers.
          role="list"
          aria-label="Steps to take part"
          sx={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "22px" }}
        >
          {STEPS.map((step, i) => (
            <Box
              component="li"
              key={step.title}
              sx={{ display: "grid", gridTemplateColumns: "2.25rem minmax(0, 1fr)", alignItems: "baseline" }}
            >
              <Box
                component="b"
                aria-hidden="true"
                sx={{
                  fontFamily: tokens.font.display,
                  fontWeight: 800,
                  fontSize: "1.5rem",
                  lineHeight: 1,
                  color: tokens.color.ochre,
                }}
              >
                {i + 1}
              </Box>
              <Box sx={{ fontSize: "1.125rem" }}>
                <Box
                  component="strong"
                  sx={{ ...strong, fontFamily: tokens.font.display, fontSize: "1.375rem", lineHeight: 1.2 }}
                >
                  {step.title}
                </Box>
                <Box component="span" sx={{ display: "block", marginTop: "2px" }}>
                  {step.text}
                </Box>
              </Box>
            </Box>
          ))}
        </Box>
        <Box
          component="p"
          sx={{ gridColumn: wide ? 2 : 1, margin: 0, maxWidth: "62ch", fontSize: "1.0625rem", lineHeight: 1.6 }}
        >
          There are four kinds of task:{" "}
          <Box component="strong" sx={strong}>
            question-answer pairs
          </Box>
          , reviewed and edited;{" "}
          <Box component="strong" sx={strong}>
            summaries
          </Box>
          , edited;{" "}
          <Box component="strong" sx={strong}>
            translation pairs
          </Box>
          , collected and checked; and a{" "}
          <Box component="strong" sx={strong}>
            text audit
          </Box>{" "}
          that flags mixed scripts, digits and junk glyphs.
        </Box>
      </Box>
    </Box>
  );
}
