import { useEffect, useRef, useState } from "react";
import { Box, Link, ThemeProvider, Typography } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import ArrowForward from "@mui/icons-material/ArrowForward";
import themeDefault from "../../../theme/theme";
import tokens from "../../../theme/tokens";
import ContourField from "./ContourField";
import DialectMapBand from "./DialectMapBand";
import DetailSlot, { PLOT_SCROLL_CLEARANCE, useSelection } from "./DetailSlot";
import DialectPlate from "./DialectPlate";
import JoinPanel from "./JoinPanel";
import KeyButton from "./KeyButton";
import LoginSheet from "./LoginSheet";
import CustomizedSnackbars from "../../component/common/Snackbar";
import { consumeSessionExpiredNotice } from "../../../../utils/sessionExpiry";
import Masthead from "./Masthead";
import OnboardingSteps from "./OnboardingSteps";
import PlatformSection from "./PlatformSection";
import PlotField from "./PlotField";
import { LANGUAGES, OPEN_STATUS } from "./landingData";
import useReducedMotion from "./useReducedMotion";
import useSheetScrollbars from "./useSheetScrollbars";

// The masthead is drawn over the top of the sheet (so it can sit before <main>
// and still share the sheet's ground); the sheet's content starts below it.
const MASTHEAD_CLEARANCE = { xs: 108, md: 92 };
// The plate sits beside the headline from this width: its plot field has 3
// columns of smaller plots at 1024px (4 from about 1350px), so a filled territory
// (Kokborok, the first plot) is inside the first viewport at 1024x768 and up.
// The 17px classic scrollbar is allowed for: the plate still gets 3 columns at
// a 1007px layout width. Below it the plate stacks under the headline and Join
// (and spreads across the full width).
const SIDE_BY_SIDE = "@media (min-width: 1024px)";

const UPSTREAM_URL = "https://github.com/AI4Bharat/Shoonya";

const rise = keyframes`
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: none; }
`;
const fade = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

// One orchestrated entrance: each part of the sheet rises in turn. With reduced
// motion nothing is animated and every part is simply there.
const enter = (animated, step) =>
  animated
    ? {
        animation: `${rise} 640ms cubic-bezier(0.2, 0.7, 0.2, 1) ${step * 90}ms both`,
      }
    : {};

// Ticked grid-reference margins. Decorative, so the whole layer is hidden from
// assistive tech and ignores pointer input.
const tickLayer = (side) => ({
  position: "absolute",
  top: 0,
  bottom: 0,
  [side]: 0,
  width: { xs: 10, md: 20 },
  pointerEvents: "none",
  backgroundImage: [
    `repeating-linear-gradient(to bottom, ${tokens.color.ochre} 0 1px, transparent 1px 72px)`,
    `repeating-linear-gradient(to bottom, ${tokens.color.contour} 0 1px, transparent 1px 12px)`,
  ].join(", "),
  backgroundRepeat: "no-repeat",
  backgroundSize: { xs: "10px 100%, 5px 100%", md: "20px 100%, 9px 100%" },
  backgroundPosition: side === "left" ? "left top" : "right top",
  transform: side === "right" ? "scaleX(-1)" : "none",
  opacity: 0.7,
});

const GRID_LETTERS = ["A", "B", "C", "D", "E", "F", "G"];

function GridMargins() {
  return (
    <Box
      aria-hidden="true"
      sx={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      <Box sx={tickLayer("left")} />
      <Box sx={tickLayer("right")} />
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          position: "absolute",
          top: 6,
          left: 40,
          right: 40,
          justifyContent: "space-between",
          fontFamily: tokens.font.label,
          fontWeight: 600,
          fontSize: "0.6875rem",
          letterSpacing: "0.2em",
          color: tokens.color.ochre,
          opacity: 0.8,
        }}
      >
        {GRID_LETTERS.map((letter) => (
          <span key={letter}>{letter}</span>
        ))}
      </Box>
    </Box>
  );
}

const keyChip = (fill, outline) => ({
  display: "inline-block",
  width: 14,
  height: 14,
  marginRight: tokens.space(1),
  borderRadius: "3px",
  background: fill,
  border: `1.5px solid ${outline}`,
  verticalAlign: "-2px",
});

/**
 * The landing page at `/`: one survey map of Tripura's languages, Bengali and
 * its dialects among them, with the log in sheet and the join panel hanging off it. It
 * is the only host of LoginSheet, so the "already logged in, go to /projects"
 * redirect in useLogin lives here.
 */
export default function Landing() {
  useSheetScrollbars();
  const animated = !useReducedMotion();
  const selection = useSelection("trp");
  const [loginOpen, setLoginOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  // Set when an expired session sent the visitor back here (see utils/sessionExpiry.js).
  const [expiredNotice, setExpiredNotice] = useState({ open: false, message: "" });
  useEffect(() => {
    const message = consumeSessionExpiredNotice();
    if (message) setExpiredNotice({ open: true, message });
  }, []);

  const plateRef = useRef(null);

  return (
    <ThemeProvider theme={themeDefault}>
      {/* One sheet: the forest ground, the ticked margins and the contour lines
          run from the masthead to the footer. */}
      <Box
        sx={{
          position: "relative",
          background: tokens.color.forest,
          color: tokens.color.white,
        }}
      >
        <GridMargins />
        <Masthead onLogin={() => setLoginOpen(true)} sx={enter(animated, 0)} />
        <Box component="main" sx={{ position: "relative" }}>
          <Box
            data-hero=""
            sx={{
              position: "relative",
              minHeight: "100vh",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <Box
              aria-hidden="true"
              sx={{
                position: "absolute",
                inset: 0,
                overflow: "hidden",
                pointerEvents: "none",
                ...(animated && {
                  animation: `${fade} 900ms ease-out both`,
                }),
              }}
            >
              <ContourField />
            </Box>

            <Box
              sx={{
                position: "relative",
                zIndex: 1,
                width: "100%",
                maxWidth: 1360,
                marginX: "auto",
                boxSizing: "border-box",
                paddingX: { xs: 2, md: 6 },
                // Clears the masthead, which is drawn over the top of the sheet.
                paddingTop: {
                  xs: `${MASTHEAD_CLEARANCE.xs}px`,
                  md: `${MASTHEAD_CLEARANCE.md}px`,
                },
                paddingBottom: { xs: tokens.space(6), md: tokens.space(8) },
                display: "flex",
                flexDirection: "column",
                flexGrow: 1,
              }}
            >
              <Box
                sx={{
                  display: "grid",
                  // Side by side from SIDE_BY_SIDE up; below that the plate stacks
                  // under the headline and Join.
                  gridTemplateColumns: "minmax(0, 1fr)",
                  [SIDE_BY_SIDE]: {
                    gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
                  },
                  columnGap: tokens.space(3),
                  rowGap: tokens.space(5),
                  alignItems: "start",
                  flexGrow: 1,
                }}
              >
                <Box
                  sx={{
                    [SIDE_BY_SIDE]: {
                      gridColumn: "1 / span 7",
                      // A small viewport-relative offset: the headline, Join and
                      // the Bengali plate share the first viewport.
                      paddingTop: "2vh",
                    },
                  }}
                >
                  <Typography
                    component="h1"
                    sx={{
                      ...enter(animated, 1),
                      fontFamily: tokens.font.display,
                      fontWeight: 800,
                      fontSize: "clamp(2.75rem, 1rem + 5vw, 5.5rem)",
                      // From 1024px the headline shrinks with the viewport (55px at
                      // 1024, 72px, the cap, from 1440): it fits beside the languages
                      // and leaves room below for Bengali.
                      [SIDE_BY_SIDE]: {
                        fontSize: "clamp(3rem, calc(3.85vw + 1rem), 4.5rem)",
                      },
                      lineHeight: 0.98,
                      letterSpacing: "-0.035em",
                      color: tokens.color.white,
                      maxWidth: "8em",
                    }}
                  >
                    Every language of Tripura, on{" "}
                    <Box
                      component="span"
                      sx={{ color: tokens.color.ochre, whiteSpace: "nowrap" }}
                    >
                      one map.
                    </Box>
                  </Typography>
                  {/* The lede and Join share a row where there is room, which
                      leaves the first viewport to the Bengali plate. */}
                  <Box
                    sx={{
                      marginTop: tokens.space(3),
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "flex-start",
                      columnGap: tokens.space(4),
                      rowGap: tokens.space(3),
                    }}
                  >
                    <Typography
                      sx={{
                        ...enter(animated, 2),
                        flex: "1 1 18rem",
                        maxWidth: "36ch",
                        fontSize: { xs: "1.125rem", md: "1.25rem" },
                        lineHeight: 1.45,
                        color: tokens.color.paper,
                      }}
                    >
                      We are building verified datasets for Bengali as Tripura
                      speaks it, for Kokborok and for the other languages of
                      Tripura.
                    </Typography>
                    <Box sx={enter(animated, 3)}>
                      <KeyButton
                        large
                        onClick={() => setJoinOpen(true)}
                        swatch={tokens.color.water}
                        swatchOutline={tokens.color.contour}
                        frame={tokens.color.ochre}
                        endIcon={<ArrowForward aria-hidden="true" />}
                      >
                        Join a language
                      </KeyButton>
                      <Typography
                        sx={{
                          marginTop: tokens.space(1),
                          fontSize: "0.9375rem",
                          color: tokens.color.paper,
                        }}
                      >
                        Sign-up is by invitation.
                      </Typography>
                    </Box>
                  </Box>
                  <DialectPlate
                    sx={{ ...enter(animated, 3), marginTop: tokens.space(3) }}
                  />
                </Box>

                <Box
                  ref={plateRef}
                  component="section"
                  aria-labelledby="languages-heading"
                  sx={{
                    ...enter(animated, 2),
                    [SIDE_BY_SIDE]: { gridColumn: "8 / span 5" },
                  }}
                >
                  <Typography
                    id="languages-heading"
                    component="h2"
                    sx={{
                      fontFamily: tokens.font.display,
                      fontWeight: 700,
                      fontSize: "1.75rem",
                      lineHeight: 1.1,
                      letterSpacing: "-0.01em",
                      color: tokens.color.white,
                    }}
                  >
                    The languages
                  </Typography>
                  {/* The legend belongs to the heading: it says what the colours on
                      the sheet mean. */}
                  <Typography
                    component="p"
                    aria-hidden="true"
                    sx={{
                      marginTop: tokens.space(1),
                      marginBottom: tokens.space(2),
                      fontSize: "0.8125rem",
                      lineHeight: 1.6,
                      color: tokens.color.paper,
                    }}
                  >
                    <Box
                      component="span"
                      sx={{ display: "inline-block", marginRight: tokens.space(2) }}
                    >
                      <Box
                        component="span"
                        sx={keyChip(tokens.color.vermilion, tokens.color.ochre)}
                      />
                      Has data
                    </Box>
                    <Box component="span" sx={{ display: "inline-block" }}>
                      <Box
                        component="span"
                        sx={keyChip(tokens.color.water, tokens.color.contour)}
                      />
                      {OPEN_STATUS}
                    </Box>
                  </Typography>
                  <DetailSlot
                    languages={LANGUAGES}
                    selection={selection}
                    hint="Press a language to see its data."
                    containerRef={plateRef}
                    sx={{
                      marginBottom: tokens.space(3),
                      [SIDE_BY_SIDE]: { boxShadow: "none" },
                    }}
                  />
                  {/* A focused plot is scrolled clear of the sticky detail slot. */}
                  <Box sx={PLOT_SCROLL_CLEARANCE}>
                    <PlotField
                      languages={LANGUAGES}
                      selectedCode={selection.selectedCode}
                      onSelect={selection.select}
                      onEscape={selection.close}
                    />
                  </Box>
                </Box>
              </Box>
            </Box>
          </Box>

          {/* Below the fold the sheet carries on: the contours run on at low
              contrast under the onboarding and the researcher section. */}
          <Box sx={{ position: "relative" }}>
            <Box
              aria-hidden="true"
              sx={{
                position: "absolute",
                inset: 0,
                overflow: "hidden",
                pointerEvents: "none",
                opacity: 0.5,
                transform: "scaleX(-1)",
              }}
            >
              <ContourField />
            </Box>
            <DialectMapBand />
            <OnboardingSteps />
            <PlatformSection />
          </Box>
        </Box>

        <Box
          component="footer"
          sx={{
            position: "relative",
            zIndex: 1,
            paddingY: tokens.space(4),
            borderTop: `1px solid ${tokens.color.contour}`,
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
            <Link
              href={UPSTREAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              underline="always"
              sx={{ color: tokens.color.paper, fontSize: "0.9375rem" }}
            >
              Built on Shoonya by AI4Bharat
            </Link>
          </Box>
        </Box>

        <LoginSheet open={loginOpen} onClose={() => setLoginOpen(false)} />
        <JoinPanel open={joinOpen} onClose={() => setJoinOpen(false)} />
        <CustomizedSnackbars
          open={expiredNotice.open}
          handleClose={() =>
            setExpiredNotice((current) => ({ ...current, open: false }))
          }
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
          variant="info"
          message={expiredNotice.message}
        />
      </Box>
    </ThemeProvider>
  );
}
