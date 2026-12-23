import { Box, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";

const STEPS = [
  {
    title: "Get invited",
    text: "Sign-up is by invitation, so start by asking to join a language.",
  },
  {
    title: "Pick a language",
    text: "Choose the Bengali dialect or other language of Tripura you know best.",
  },
  {
    title: "Do your first task",
    text: "Label, edit or verify a piece of text in your language.",
  },
];

// Wordless arrow between steps; decorative.
const Arrow = () => (
  <Box
    component="svg"
    aria-hidden="true"
    focusable="false"
    viewBox="0 0 48 16"
    sx={{
      display: { xs: "none", md: "block" },
      position: "absolute",
      top: tokens.space(1),
      right: `-${tokens.space(5)}`,
      width: 48,
      height: 16,
    }}
  >
    <path
      d="M1 8 H44 M37 2 L45 8 L37 14"
      fill="none"
      stroke={tokens.color.ochre}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Box>
);

/**
 * The three ways in, as an ordered list with large survey-sheet numerals. It sits
 * on the forest sheet (the sheet does not end at the fold): white heading, paper
 * text, ochre rules, arrows and numerals.
 */
export default function OnboardingSteps() {
  return (
    <Box
      component="section"
      aria-labelledby="onboarding-heading"
      sx={{
        position: "relative",
        zIndex: 1,
        color: tokens.color.paper,
        paddingTop: { xs: tokens.space(6), md: tokens.space(10) },
        paddingBottom: { xs: tokens.space(4), md: tokens.space(6) },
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
          id="onboarding-heading"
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
          How to take part
        </Typography>
        <Box
          component="ol"
          role="list"
          aria-label="Steps to take part"
          sx={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            // More room above than below the heading.
            marginTop: { xs: tokens.space(4), md: tokens.space(6) },
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" },
            columnGap: tokens.space(8),
            rowGap: tokens.space(4),
          }}
        >
          {STEPS.map((step, index) => (
            <Box
              component="li"
              key={step.title}
              sx={{
                position: "relative",
                borderTop: `2px solid ${tokens.color.ochre}`,
                paddingTop: tokens.space(1),
              }}
            >
              <Typography
                component="span"
                aria-hidden="true"
                sx={{
                  display: "block",
                  fontFamily: tokens.font.display,
                  fontWeight: 800,
                  fontSize: { xs: "3.5rem", md: "5rem" },
                  lineHeight: 1,
                  letterSpacing: "-0.04em",
                  color: tokens.color.ochre,
                }}
              >
                {index + 1}
              </Typography>
              <Typography
                component="p"
                sx={{
                  marginTop: tokens.space(2),
                  fontFamily: tokens.font.display,
                  fontWeight: 700,
                  fontSize: "1.375rem",
                  lineHeight: 1.2,
                  color: tokens.color.white,
                }}
              >
                {step.title}
              </Typography>
              <Typography
                sx={{
                  marginTop: tokens.space(1),
                  fontSize: "1rem",
                  lineHeight: 1.5,
                  maxWidth: "32ch",
                }}
              >
                {step.text}
              </Typography>
              {index < STEPS.length - 1 && <Arrow />}
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
