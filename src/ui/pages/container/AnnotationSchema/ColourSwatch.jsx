import React from "react";
import PropTypes from "prop-types";
import { Box } from "@mui/material";

// The server's colours for span labels (backend annotation_schema/palette.py): these values are data, the form
// annotators see is drawn with them.
export const COLOURS = [
  { value: "green", name: "Green", hex: "#1b7f3b" },
  { value: "red", name: "Red", hex: "#a8232b" },
  { value: "amber", name: "Amber", hex: "#946000" },
  { value: "blue", name: "Blue", hex: "#1f5fa8" },
  { value: "purple", name: "Purple", hex: "#6f3fa0" },
  { value: "teal", name: "Teal", hex: "#0f766e" },
  { value: "grey", name: "Grey", hex: "#5f6368" },
];

/** A colour is always named: the square alone would say nothing to someone who cannot tell it apart. */
const ColourSwatch = ({ colour }) => (
  <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
    <Box
      component="span"
      aria-hidden="true"
      sx={{ width: 16, height: 16, borderRadius: "3px", backgroundColor: colour.hex, flexShrink: 0 }}
    />
    {colour.name}
  </Box>
);

ColourSwatch.propTypes = {
  colour: PropTypes.shape({ name: PropTypes.string.isRequired, hex: PropTypes.string.isRequired }).isRequired,
};

export default ColourSwatch;
