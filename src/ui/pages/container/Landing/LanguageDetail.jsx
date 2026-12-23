import { useEffect, useId, useRef } from "react";
import { Box, Button, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";
import { OPEN_STATUS, isFilled, totalItems } from "./landingData";
import { formatCount, languageTag } from "./LanguagePlot";

/**
 * Detail sheet for one language. Escape (with focus inside the sheet) or Close
 * calls `onClose` and returns focus to that language's plot. `autoFocus` (default true) moves focus into
 * the sheet when it mounts; pass false for a sheet that is shown on page load.
 */
export default function LanguageDetail({ language, onClose, autoFocus = true }) {
  const panelRef = useRef(null);
  const headingId = useId();
  const filled = isFilled(language);

  // Move focus into the sheet when it opens. Switching language keeps focus where it is.
  useEffect(() => {
    if (autoFocus) panelRef.current.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus goes back to the plot of the language being shown now, looked up by
  // code, so it is right however the sheet was opened or switched (no stale opener).
  const close = () => {
    onClose();
    const plot = document.querySelector(`[data-plot-code="${language.code}"]`);
    if (plot) plot.focus();
  };

  return (
    <Box
      ref={panelRef}
      component="section"
      role="region"
      aria-label={language.name}
      tabIndex={-1}
      onKeyDown={(event) => {
        // Only keys pressed inside the sheet; nothing listens on the document.
        if (event.key === "Escape") close();
      }}
      sx={{
        background: tokens.color.paper,
        color: tokens.color.ink,
        borderRadius: tokens.radius.sm,
        padding: tokens.space(1.5),
        outline: "none",
      }}
    >
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: tokens.space(1),
        }}
      >
        <Typography
          id={headingId}
          component="h3"
          sx={{
            fontFamily: tokens.font.display,
            fontWeight: 700,
            fontSize: "1.5rem",
            // A long name wraps inside the panel at large text sizes.
            minWidth: 0,
            overflowWrap: "anywhere",
          }}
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
        <Button
          type="button"
          onClick={close}
          variant="outlined"
          size="small"
          sx={{
            color: tokens.color.forest,
            borderColor: tokens.color.forest,
          }}
        >
          Close
        </Button>
      </Box>
      {filled ? (
        <>
          <Box
            component="ul"
            sx={{ listStyle: "none", margin: 0, marginTop: tokens.space(0.5), padding: 0 }}
          >
            {language.datasets.map((dataset) => (
              <li key={dataset.label}>
                {dataset.label}:{" "}
                <strong className="tabular">{formatCount(dataset.count)}</strong>
              </li>
            ))}
          </Box>
          <Typography
            className="tabular"
            sx={{ marginTop: tokens.space(0.5), fontSize: "1rem" }}
          >
            {formatCount(totalItems(language))} items in all
          </Typography>
        </>
      ) : (
        <Typography sx={{ marginTop: tokens.space(0.5), fontSize: "1rem" }}>
          {OPEN_STATUS}. Nothing is annotated in this{" "}
          {language.kind === "dialect" ? "dialect" : "language"} yet, so you
          could be the first.
        </Typography>
      )}
    </Box>
  );
}
