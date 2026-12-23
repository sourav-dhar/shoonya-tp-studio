import React from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";
import { Lines, textStyle } from "./parts";

/** How far a later publication could take an export with these terms (hub/licenses.py). */
export function reachOf(visibility = []) {
  if (visibility.includes("public")) return "Private. Publishing, when it arrives, can make it gated or public.";
  if (visibility.includes("gated")) return "Private. Publishing, when it arrives, can make it gated at most.";
  return "Private, and it has to stay private.";
}

/** Why the licence is what it is, and what it covers: the server's own words. */
export const Why = ({ licensing }) => (
  <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
    {licensing.reasons.length > 0 && <Lines lines={licensing.reasons} />}
    <Typography variant="body2" sx={textStyle}>
      {licensing.covers}
    </Typography>
  </Box>
);

Why.propTypes = { licensing: PropTypes.shape({ reasons: PropTypes.array, covers: PropTypes.string }).isRequired };
