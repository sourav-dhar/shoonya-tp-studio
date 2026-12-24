import { forwardRef } from "react";
import { Box } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import tokens from "../../../theme/tokens";

const wipe = keyframes`
  from { clip-path: inset(0 0 100% 0); transform: translateY(-6px); }
  to { clip-path: inset(0 0 0 0); transform: none; }
`;

const cell = { gridArea: "1 / 1", minWidth: 0, overflowWrap: "anywhere" };

/** One language in words. `title` is the element of the name: a heading on the card that shows, a plain box in the
    hidden copies that only hold its height. */
function Words({ stop, title, compact, narrow }) {
  return (
    <>
      <Box
        component={title}
        sx={{
          margin: 0,
          fontFamily: tokens.font.display,
          fontWeight: 800,
          // Capped by the screen's width where the card is the full width, so that a long name is not broken in two.
          fontSize: narrow ? "min(2.5rem, 12vw)" : compact ? "2.125rem" : "2.5rem",
          lineHeight: 1.05,
          letterSpacing: "-0.025em",
        }}
      >
        {stop.name}
      </Box>
      {stop.share && (
        <Box component="p" className="tabular" sx={{ margin: 0, marginTop: "4px", fontWeight: 700 }}>
          {stop.share} of the state’s people, 2011 Census
        </Box>
      )}
      <Box component="p" sx={{ margin: 0, marginTop: tokens.space(1), fontSize: "1.0625rem", lineHeight: 1.45 }}>
        {stop.area}
      </Box>
      {stop.datasets && (
        <Box
          component="ul"
          sx={{
            listStyle: "none",
            margin: 0,
            marginTop: "18px",
            padding: 0,
            paddingTop: tokens.space(2),
            borderTop: `1px solid ${tokens.color.ink}33`,
            display: "grid",
            gap: "4px",
          }}
        >
          {stop.datasets.map((dataset) => (
            <li key={dataset.label}>
              <Box
                component="strong"
                className="tabular"
                sx={{
                  display: "inline-block",
                  minWidth: "3.4em",
                  fontFamily: tokens.font.display,
                  fontWeight: 700,
                  fontSize: "1.375rem",
                  lineHeight: 1.3,
                }}
              >
                {dataset.count.toLocaleString("en-US")}
              </Box>{" "}
              {dataset.label}
            </li>
          ))}
        </Box>
      )}
    </>
  );
}

/**
 * The paper card: the language that the map is showing. It is as tall as the tallest card of its group, so that the
 * names below it do not move while the tour runs. `announce` makes a screen reader say each change.
 */
const LanguageCard = forwardRef(function LanguageCard({ stops, stop, announce, wiped, compact, narrow }, ref) {
  return (
    <Box
      ref={ref}
      sx={{
        display: "grid",
        alignContent: "start",
        minHeight: narrow ? 158 : 174,
        boxSizing: "border-box",
        padding: "20px 20px 22px",
        borderRadius: tokens.radius.sm,
        background: tokens.color.paper,
        color: tokens.color.ink,
        overflow: "hidden",
      }}
    >
      <Box data-card="" aria-live={announce ? "polite" : "off"} aria-atomic="true" sx={cell}>
        <Box
          key={stop.code}
          sx={
            wiped
              ? {
                  animation: `${wipe} 0.45s cubic-bezier(0.16, 1, 0.3, 1)`,
                  "@media (prefers-reduced-motion: reduce)": { animation: "none" },
                }
              : undefined
          }
        >
          <Words stop={stop} title="h2" compact={compact} narrow={narrow} />
        </Box>
      </Box>
      {stops.map((each) => (
        <Box key={each.code} aria-hidden="true" sx={{ ...cell, visibility: "hidden" }}>
          <Words stop={each} title="div" compact={compact} narrow={narrow} />
        </Box>
      ))}
    </Box>
  );
});

export default LanguageCard;
