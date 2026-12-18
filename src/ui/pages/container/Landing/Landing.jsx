import { useEffect, useRef, useState } from "react";
import { Box, Link, ThemeProvider, Typography } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import ArrowForward from "@mui/icons-material/ArrowForward";
import themeDefault from "../../../theme/theme";
import tokens from "../../../theme/tokens";
import ContourField from "./ContourField";
import LanguageDetail from "./LanguageDetail";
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
// Space kept clear above a focused plot: the sticky detail slot's top offset,
// its measured height (set as a CSS variable by Landing) and some air.
const SLOT_HEIGHT_VAR = "--detail-slot-height";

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
 * The landing page at `/`: one survey sheet of Tripura's languages with the log
 * in sheet and the join panel hanging off it. It is the only host of LoginSheet,
 * so the "already logged in, go to /projects" redirect in useLogin lives here.
 */
export default function Landing() {
  useSheetScrollbars();
  const animated = !useReducedMotion();
  const [selectedCode, setSelectedCode] = useState("trp");
  // The default detail is shown on page load without taking focus; once the
  // visitor has pressed a plot, opening the detail moves focus into it.
  const [interacted, setInteracted] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  // Set when an expired session sent the visitor back here (see utils/sessionExpiry.js).
  const [expiredNotice, setExpiredNotice] = useState({ open: false, message: "" });
  useEffect(() => {
    const message = consumeSessionExpiredNotice();
    if (message) setExpiredNotice({ open: true, message });
  }, []);

  const plateRef = useRef(null);
  const slotRef = useRef(null);

  // Publish the slot's measured height so focused plots can be scrolled clear of
  // it. The variable follows the slot as text size or width change its height.
  useEffect(() => {
    const plate = plateRef.current;
    const slot = slotRef.current;
    if (!plate || !slot || typeof ResizeObserver === "undefined")
      return undefined;
    const publish = () =>
      plate.style.setProperty(SLOT_HEIGHT_VAR, `${slot.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(slot);
    return () => observer.disconnect();
  }, []);

  const selected = LANGUAGES.find((language) => language.code === selectedCode);

  // Pressing the selected plot again closes its detail, as aria-pressed implies.
  const handleSelect = (code) => {
    setInteracted(true);
    setSelectedCode((current) => (current === code ? null : code));
  };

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
                      // Top-aligned with a viewport-relative offset, so the headline and
                      // Join stay inside the first viewport however tall the plate is.
                      paddingTop: "14vh",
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
                      // From 1024px the headline shrinks with the viewport (56px at
                      // 1024, 88px, the cap, from 1440) so it fits beside the plate.
                      [SIDE_BY_SIDE]: {
                        fontSize: "clamp(3rem, calc(7.69vw - 1.42rem), 5.5rem)",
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
                      one sheet.
                    </Box>
                  </Typography>
                  <Typography
                    sx={{
                      ...enter(animated, 2),
                      marginTop: tokens.space(4),
                      maxWidth: "30ch",
                      fontSize: { xs: "1.125rem", md: "1.375rem" },
                      lineHeight: 1.45,
                      color: tokens.color.paper,
                    }}
                  >
                    We are building verified datasets for Kokborok and the other
                    languages of Tripura.
                  </Typography>
                  <Box
                    sx={{ ...enter(animated, 3), marginTop: tokens.space(5) }}
                  >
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
                        marginTop: tokens.space(2),
                        fontSize: "0.9375rem",
                        color: tokens.color.paper,
                      }}
                    >
                      Sign-up is by invitation.
                    </Typography>
                  </Box>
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
                  {/* One slot for the detail, always rendered. Every language's detail is
                    also laid out, invisibly, in the same grid cell, so the slot is as
                    tall as the tallest one at any text size: opening, switching or
                    closing never moves anything below it and no text spills out. It
                    stays pinned in view while plots further down are pressed. */}
                  <Box
                    ref={slotRef}
                    data-detail-slot=""
                    sx={{
                      position: "sticky",
                      top: tokens.space(1),
                      zIndex: 2,
                      marginBottom: tokens.space(3),
                      display: "grid",
                      borderRadius: tokens.radius.sm,
                      // A single soft shadow, only where the slot pins over plots
                      // scrolling beneath it (the stacked layout).
                      boxShadow: "0 8px 20px rgba(0, 0, 0, 0.3)",
                      [SIDE_BY_SIDE]: { boxShadow: "none" },
                      "& > *": { gridArea: "1 / 1", boxSizing: "border-box" },
                    }}
                  >
                    {LANGUAGES.map((language) => (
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
                        onClose={() => setSelectedCode(null)}
                        autoFocus={interacted}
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
                        <Typography sx={{ fontSize: "1rem" }}>
                          Press a language to see its data.
                        </Typography>
                      </Box>
                    )}
                  </Box>
                  {/* A focused plot is scrolled clear of the sticky detail slot. */}
                  <Box
                    sx={{
                      "& [data-plot-code]": {
                        scrollMarginTop: `calc(var(${SLOT_HEIGHT_VAR}, 140px) + ${tokens.space(3)})`,
                      },
                    }}
                  >
                    <PlotField
                      languages={LANGUAGES}
                      selectedCode={selectedCode}
                      onSelect={handleSelect}
                      onEscape={() => setSelectedCode(null)}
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
