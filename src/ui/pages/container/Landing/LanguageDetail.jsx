import { useEffect, useId, useRef } from "react";
import { Box, Button, Typography } from "@mui/material";
import tokens from "../../../theme/tokens";
import { isFilled, totalItems } from "./landingData";
import { LANG_TAG, formatCount } from "./LanguagePlot";


/**
 * Detail sheet for one language. Escape or Close calls `onClose` and returns
 * focus to the plot that was focused when the sheet opened.
 */
export default function LanguageDetail({ language, onClose }) {
  const panelRef = useRef(null);
  const openerRef = useRef(null);
  const headingId = useId();
  const filled = isFilled(language);

  // Remember the control that opened the sheet, then move focus into it.
  useEffect(() => {
    const active = document.activeElement;
    if (active && active !== document.body && !panelRef.current.contains(active)) {
      openerRef.current = active;
    }
    panelRef.current.focus({ preventScroll: true });
  }, [language.code]);

  const close = () => {
    const opener = openerRef.current;
    onClose();
    if (opener && opener.isConnected) opener.focus();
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
            <span lang={LANG_TAG[language.nativeScript]}>{language.nativeName}</span>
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
