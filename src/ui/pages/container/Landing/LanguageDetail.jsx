import { useEffect, useId, useRef } from "react";
import { Box, Button, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";
import { isFilled, totalItems } from "./landingData";
import { formatCount, languageTag } from "./LanguagePlot";

/**
 * Detail sheet for one language. Escape or Close calls `onClose` and returns
 * focus to that language's plot.
 */
export default function LanguageDetail({ language, onClose }) {
  const panelRef = useRef(null);
  const headingId = useId();
  const filled = isFilled(language);

  // Move focus into the sheet when it opens. Switching language keeps focus where it is.
  useEffect(() => {
    panelRef.current.focus({ preventScroll: true });
  }, []);

  // Focus goes back to the plot of the language being shown now, looked up by
  // code, so it is right however the sheet was opened or switched (no stale opener).
  const close = () => {
    onClose();
    const plot = document.querySelector(`[data-plot-code="${language.code}"]`);
    if (plot) plot.focus();
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  return (
    <Box
      ref={panelRef}
      component="section"
      role="region"
      aria-label={language.name}
      tabIndex={-1}
      sx={{
        background: tokens.color.paper,
        color: tokens.color.ink,
        borderRadius: tokens.radius.sm,
        padding: tokens.space(2),
        outline: "none",
      }}
    >
      <Typography
        id={headingId}
        component="h3"
        sx={{ fontFamily: tokens.font.display, fontWeight: 700, fontSize: "1.5rem" }}
      >
        {language.nativeName ? (
          <>
            <span lang={languageTag(language)}>{language.nativeName}</span>
            {" "}
            <Box component="span" lang="en" sx={{ fontSize: "1rem", fontWeight: 400 }}>
              {language.name}
            </Box>
          </>
        ) : (
          <span lang="en">{language.name}</span>
        )}
      </Typography>
      {filled ? (
        <>
          <Box component="ul" sx={{ listStyle: "none", margin: 0, padding: 0 }}>
            {language.datasets.map((dataset) => (
              <li key={dataset.label}>
                {dataset.label}: <strong>{formatCount(dataset.count)}</strong>
              </li>
            ))}
          </Box>
          <Typography sx={{ marginTop: tokens.space(1) }}>
            {formatCount(totalItems(language))} items in all
          </Typography>
        </>
      ) : (
        <Typography>No data yet. Be the first to annotate this language.</Typography>
      )}
      <Button
        type="button"
        onClick={close}
        variant="outlined"
        sx={{
          marginTop: tokens.space(2),
          color: tokens.color.forest,
          borderColor: tokens.color.forest,
        }}
      >
        Close
      </Button>
    </Box>
  );
}
