import React from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";

/** One step of the import, under its own heading. */
const Section = ({ id, title, children }) => (
  <Box component="section" aria-labelledby={id} sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 4 }}>
    <Typography id={id} component="h2" variant="h5" sx={{ fontWeight: 700, mb: 2 }}>
      {title}
    </Typography>
    {children}
  </Box>
);

Section.propTypes = { id: PropTypes.string.isRequired, title: PropTypes.string.isRequired, children: PropTypes.node };

export default Section;
