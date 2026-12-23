// The toolbar of phonetic typing: on or off, the script, "undo spelling" for phones (no Ctrl+Z there) and the help.
// Not drawn for languages that are never converted.
import PropTypes from "prop-types";
import React, { useState } from "react";
import { Alert, Box, Button, FormControlLabel, IconButton, Popover, Switch, TextField, Typography } from "@mui/material";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import { SCRIPTS } from "../../../../utils/phonetic/scripts";
import { setPhonetic, undoSpelling, usePhonetic } from "../../../../utils/phonetic/store";
import { HELP, TIPS } from "./help";

// A press must not take the focus from the field: a Label Studio committed line saves when it loses it.
const keepFocus = (event) => event.preventDefault();

const PhoneticBar = ({ language, sx }) => {
  const { available, enabled, script, failed, setEnabled } = usePhonetic(language);
  const [helpAt, setHelpAt] = useState(null);
  if (!available) return null;
  const help = HELP[script];
  return (
    <Box
      role="group"
      aria-label="Phonetic typing"
      data-testid="phonetic-bar"
      // Positioned, with a background: on a phone the screens' own buttons can overflow into the space below them,
      // and a press on this toolbar must never reach one of those.
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 1.5,
        rowGap: 0.5,
        py: 0.5,
        position: "relative",
        zIndex: 1,
        bgcolor: "background.paper",
        ...sx,
      }}
    >
      <FormControlLabel
        sx={{ mr: 0 }}
        control={<Switch size="small" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />}
        label={<Typography variant="body2">Phonetic typing</Typography>}
      />
      <TextField
        select
        size="small"
        value={script}
        disabled={!enabled}
        onChange={(event) => setPhonetic(language, { script: event.target.value })}
        SelectProps={{ native: true }}
        inputProps={{ "aria-label": "Script" }}
        // The size goes on the box, not on the list alone: the line height is taken there (from the 20 px body text,
        // it would stand taller than the list and cut the lower half of the letters off).
        sx={{ "& .MuiInputBase-root": { fontSize: "0.875rem" }, "& select": { py: 0.5 } }}
      >
        {Object.entries(SCRIPTS).map(([id, { label }]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </TextField>
      <Button size="small" variant="text" disabled={!enabled} onMouseDown={keepFocus} onClick={undoSpelling}>
        Undo spelling
      </Button>
      <IconButton
        size="small"
        aria-label="Spelling help"
        aria-haspopup="dialog"
        aria-expanded={Boolean(helpAt)}
        onClick={(event) => setHelpAt(event.currentTarget)}
      >
        <HelpOutlineIcon fontSize="small" />
      </IconButton>
      {failed && (
        <Alert severity="warning" sx={{ py: 0 }}>
          The typing rules could not be loaded: text stays as you type it. Check the connection and type again.
        </Alert>
      )}
      <Popover
        open={Boolean(helpAt)}
        anchorEl={helpAt}
        onClose={() => setHelpAt(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        PaperProps={{ role: "dialog", "aria-label": "How to spell", sx: { p: 2, boxSizing: "border-box", maxWidth: "min(380px, calc(100% - 32px))" } }}
      >
        <Typography variant="subtitle2" component="h2" gutterBottom>
          How to spell
        </Typography>
        <Box component="dl" sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: "2px 16px", m: 0 }}>
          {[...help.examples, ...help.keys].map(([typed, written]) => (
            <Box key={typed} sx={{ display: "flex", gap: 1, justifyContent: "space-between" }}>
              <Box component="dt" sx={{ fontFamily: "monospace" }}>
                {typed}
              </Box>
              <Box component="dd" sx={{ m: 0 }}>
                {written}
              </Box>
            </Box>
          ))}
        </Box>
        <Box component="ul" sx={{ pl: 2.5, mb: 1 }}>
          {TIPS.map((tip) => (
            <Typography key={tip} component="li" variant="body2">
              {tip}
            </Typography>
          ))}
        </Box>
        <Typography variant="caption" color="text.secondary">
          {help.credit} Typing stays in this browser.
        </Typography>
      </Popover>
    </Box>
  );
};

PhoneticBar.propTypes = {
  language: PropTypes.string,
  sx: PropTypes.object,
};

export default PhoneticBar;
