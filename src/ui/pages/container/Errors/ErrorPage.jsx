import React, { useEffect } from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";

// The frame the three error pages share: one h1, one sentence and the actions. Plain MUI with theme values until
// 3a-3b moves these pages onto `PageHeader`. Typography is the existing `h3` (as the h1) and `body1` only (P13).
//
// The page is the `main` landmark of its screen and names the browser tab with its own title (a fixed sentence: never
// the address or the error), putting the old title back when it goes away. When Layout gets its own `<main>` (3a-3b.1)
// the `component="main"` below goes.
const ErrorPage = ({ title, children, actions }) => {
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);
  return (
    <Box component="main" sx={{ p: { xs: 3, md: 6 }, maxWidth: 720, mx: "auto" }}>
      <Typography variant="h3" component="h1" gutterBottom>
        {title}
      </Typography>
      <Typography variant="body1" sx={{ mb: 3 }}>
        {children}
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2 }}>{actions}</Box>
    </Box>
  );
};

ErrorPage.propTypes = {
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
  actions: PropTypes.node.isRequired,
};

export default ErrorPage;
