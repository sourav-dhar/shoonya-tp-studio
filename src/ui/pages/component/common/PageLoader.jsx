import React from "react";
import PropTypes from "prop-types";
import { Box, CircularProgress, Typography } from "@mui/material";

// A page-sized "loading" state: a spinner and its words, announced to screen readers as a status.
// `label` is the visible text and the spinner's accessible name ("Checking access" while the role is not known yet).
const PageLoader = ({ label = "Loading" }) => (
  <Box
    role="status"
    sx={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 2,
      p: 6,
      minHeight: "40vh",
    }}
  >
    <CircularProgress aria-label={label} />
    <Typography variant="body1">{label}</Typography>
  </Box>
);

PageLoader.propTypes = { label: PropTypes.string };

export default PageLoader;
