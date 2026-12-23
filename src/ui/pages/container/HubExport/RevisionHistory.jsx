/** The versions that went into one repository, newest first, and who asked for each to be published, and when. */
import React from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";
import { tokens } from "../../../theme/tokens";
import { when } from "./exportModel";
import { Part, textStyle } from "./parts";

function lineOf(publication) {
  const { visibility, license, state, requested_at: at } = publication;
  const who = publication.requested_by || "a deleted account";
  const asked = `asked for by ${who} on ${when(at)}`;
  if (state === "done") return `Made ${visibility} under ${license}: ${asked}.`;
  if (state === "pending") return `Publishing as ${visibility} under ${license}: ${asked}, waiting for an answer.`;
  return `Recorded as not made ${visibility} under ${license} (${asked}): ${publication.error_message}`;
}

const RevisionHistory = ({ jobs, repoId }) => {
  const versions = jobs
    .filter((job) => job.repo_id === repoId && (job.state === "pushed" || job.publications?.length))
    .sort((a, b) => b.version - a.version);
  if (!versions.length) return null;
  return (
    <Part title="History of this repository">
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {versions.map((job) => (
          <Box component="li" key={job.id} sx={{ py: 1, borderTop: `1px solid ${tokens.color.water}` }}>
            <Typography variant="body2" sx={{ ...textStyle, fontWeight: 700 }}>
              Version {job.version} · <bdi>{job.tag || `shoonya-export-${job.version}`}</bdi>
            </Typography>
            <Typography variant="body2" sx={textStyle}>
              {job.commit_sha && (
                <>
                  Commit <bdi>{job.commit_sha.slice(0, 12)}</bdi> ·{" "}
                </>
              )}
              {job.pushed_at && `sent ${when(job.pushed_at)} · `}
              consent confirmed by <bdi>{job.consent?.confirmed_by || "a deleted account"}</bdi>
            </Typography>
            {(job.publications || []).map((publication) => (
              <Typography key={publication.id} variant="body2" sx={textStyle}>
                <bdi>{lineOf(publication)}</bdi>
              </Typography>
            ))}
          </Box>
        ))}
      </Box>
    </Part>
  );
};

RevisionHistory.propTypes = { jobs: PropTypes.arrayOf(PropTypes.object).isRequired, repoId: PropTypes.string.isRequired };

export default RevisionHistory;
