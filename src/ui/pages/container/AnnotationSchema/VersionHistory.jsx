import React from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";
import { sectionTitle } from "./layout";

// the browser's own formatting: the app has no date library in its bundle
const WHEN = { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" };

function when(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-GB", WHEN);
}

/** How much a version changed. The server sends a number, not what the changes were. */
function changed({ version, change_count: count }) {
  if (version === 1) return "first version";
  return `${count} change${count === 1 ? "" : "s"}`;
}

/** The versions of a project's questions, the newest first. `active` is the version in use, with its author. */
const VersionHistory = ({ versions, active }) => (
  <Box component="section" aria-labelledby="schema-history" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 4, maxWidth: 960 }}>
    <Typography id="schema-history" component="h2" variant="h5" sx={sectionTitle}>
      History
    </Typography>
    <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {[...versions]
        .sort((a, b) => b.version - a.version)
        .map((row) => {
          const inUse = row.version === active.version;
          const author = inUse && active.created_by?.username;
          return (
            <Box component="li" key={row.version} sx={{ py: 1, borderTop: 1, borderColor: "divider", overflowWrap: "anywhere" }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {`Version ${row.version}${inUse ? " (in use)" : ""}`}
              </Typography>
              <Typography variant="body2">
                {[when(row.created_at), changed(row), author && `by ${author}`]
                  .filter(Boolean)
                  .join(" · ")}
              </Typography>
            </Box>
          );
        })}
    </Box>
  </Box>
);

VersionHistory.propTypes = {
  versions: PropTypes.arrayOf(
    PropTypes.shape({ version: PropTypes.number, created_at: PropTypes.string, change_count: PropTypes.number })
  ).isRequired,
  active: PropTypes.shape({ version: PropTypes.number, created_by: PropTypes.shape({ username: PropTypes.string }) })
    .isRequired,
};

export default VersionHistory;
