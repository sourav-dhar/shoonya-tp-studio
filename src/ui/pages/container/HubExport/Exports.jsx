/** The exports of the project, newest first, and the one that is chosen. */
import React, { useEffect } from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button, LinearProgress, Typography } from "@mui/material";
import { tokens } from "../../../theme/tokens";
import ExportReview from "./ExportReview";
import RevisionHistory from "./RevisionHistory";
import { standingOf, when } from "./exportModel";
import { Standing, textStyle } from "./parts";
import { useExportJob } from "./useExports";

const rowStyle = {
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "space-between",
  alignItems: "center",
  columnGap: 2,
  rowGap: 0.5,
  width: "100%",
  textAlign: "left",
  borderRadius: tokens.radius.sm,
  borderLeft: "4px solid transparent",
  color: tokens.color.ink,
  px: 1.5,
  py: 1,
  height: "auto",
  "&[aria-current=true]": { borderLeftColor: tokens.color.forest, bgcolor: tokens.color.white },
};

const Exports = ({ list, selected, onSelect, changes, owner, onNewName }) => {
  const open = useExportJob(selected);
  const { reload, take } = open;
  const { note } = list;
  useEffect(() => {
    if (open.job) note(open.job);
  }, [open.job, note]);
  // the exclusion list changed: the open export may be out of date now
  useEffect(() => {
    if (changes) reload();
  }, [changes, reload]);

  if (list.jobs === null) return <LinearProgress aria-label="Reading the exports" />;
  // the open export is shown in its line as it is read, without waiting for the note above
  const jobs = list.jobs.map((job) => (job.id === open.job?.id ? open.job : job));

  return (
    <>
      {list.error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={list.reload}>Try again</Button>}>
          <bdi>{list.error}</bdi>
        </Alert>
      )}
      {!list.error && !jobs.length && !selected && (
        <Typography variant="body2">This project has not been exported yet.</Typography>
      )}
      {jobs.length > 0 && (
        <Box component="ul" aria-label="Exports of this project" sx={{ listStyle: "none", m: 0, p: 0, mb: 2 }}>
          {jobs.map((job) => (
            <li key={job.id}>
              <Button sx={rowStyle} aria-current={job.id === selected} onClick={() => onSelect(job.id)}>
                <Typography variant="body2" component="span" sx={{ ...textStyle, minWidth: 0 }}>
                  <Box component="span" sx={{ fontWeight: 700 }}>
                    <bdi>{job.repo_id}</bdi>
                  </Box>
                  <Box component="span" sx={{ display: "block" }}>
                    {when(job.created_at)}
                  </Box>
                </Typography>
                <Typography variant="body2" component="span">
                  <Standing standing={standingOf(job)} />
                </Typography>
              </Button>
            </li>
          ))}
        </Box>
      )}
      {list.jobs.length < list.total && (
        <Button onClick={list.more} sx={{ mb: 2 }}>
          Show older exports
        </Button>
      )}
      {open.error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={reload}>Try again</Button>}>
          <bdi>{open.error}</bdi>
        </Alert>
      )}
      {selected && !open.job && !open.error && <LinearProgress aria-label="Reading the export" />}
      {open.job && (
        <Box sx={{ borderTop: `2px solid ${tokens.color.forest}`, pt: 2 }}>
          <ExportReview
            key={open.job.id}
            job={open.job}
            owner={owner}
            onTake={take}
            onReload={reload}
            onNewName={onNewName}
          />
          <RevisionHistory jobs={jobs} repoId={open.job.repo_id} more={list.jobs.length < list.total} />
        </Box>
      )}
    </>
  );
};

Exports.propTypes = {
  list: PropTypes.shape({
    jobs: PropTypes.array,
    total: PropTypes.number,
    error: PropTypes.string,
    reload: PropTypes.func,
    more: PropTypes.func,
    note: PropTypes.func,
  }).isRequired,
  selected: PropTypes.number,
  onSelect: PropTypes.func.isRequired,
  /** how often the exclusion list was changed while the window was open */
  changes: PropTypes.number.isRequired,
  owner: PropTypes.bool.isRequired,
  onNewName: PropTypes.func.isRequired,
};

export default Exports;
