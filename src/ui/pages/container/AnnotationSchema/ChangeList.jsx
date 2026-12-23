import React from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { describeChange } from "./changeWords";

const STATUS = {
  refused: { word: "Refused", Icon: ErrorOutlineIcon, colour: "error.main", rank: 0 },
  warning: { word: "Warning", Icon: WarningAmberIcon, colour: "warning.main", rank: 1 },
  allowed: { word: "Allowed", Icon: CheckCircleOutlineIcon, colour: "success.main", rank: 2 },
};

export const statusOf = (change) => {
  if (!change.allowed) return "refused";
  return change.warning ? "warning" : "allowed";
};

/**
 * Each change of a dry run: whether it may be published (a word and an icon, not colour alone), what it is, how many
 * annotations it touches, and the server's reason or warning. Refused ones come first, then those with a warning.
 */
const ChangeList = ({ result, before, after }) => (
  <Box component="ul" aria-label="Changes" sx={{ listStyle: "none", m: 0, p: 0, alignSelf: "stretch" }}>
    {[...result.changes]
      .sort((a, b) => STATUS[statusOf(a)].rank - STATUS[statusOf(b)].rank)
      .map((change) => {
        const { word, Icon, colour } = STATUS[statusOf(change)];
        const { title, usage } = describeChange(change, before, after, result);
        const why = change.reason || change.warning;
        return (
          <Box
            component="li"
            key={`${change.kind} ${change.path}`}
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "7.5rem minmax(0, 1fr)" },
              columnGap: 2,
              py: 1.5,
              borderTop: 1,
              borderColor: "divider",
              overflowWrap: "anywhere",
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", alignSelf: "start", gap: 0.75 }}>
              <Icon fontSize="small" sx={{ color: colour }} aria-hidden />
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {word}
              </Typography>
            </Box>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {title}
              </Typography>
              {usage && <Typography variant="body2">{usage}</Typography>}
              {why && (
                <Typography variant="body2" sx={{ color: "text.secondary", maxWidth: "70ch" }}>
                  {why}
                </Typography>
              )}
            </Box>
          </Box>
        );
      })}
  </Box>
);

ChangeList.propTypes = {
  result: PropTypes.shape({
    changes: PropTypes.arrayOf(
      PropTypes.shape({
        kind: PropTypes.string,
        path: PropTypes.string,
        allowed: PropTypes.bool,
        reason: PropTypes.string,
        warning: PropTypes.string,
      })
    ).isRequired,
  }).isRequired,
  before: PropTypes.shape({ fields: PropTypes.array, questions: PropTypes.array }).isRequired,
  after: PropTypes.shape({ fields: PropTypes.array, questions: PropTypes.array }).isRequired,
};

export default ChangeList;
