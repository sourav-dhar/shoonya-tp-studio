import React, { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { Box, Button, Typography } from "@mui/material";
import { Fact, Facts } from "./Facts";
import JobStatus from "./JobStatus";
import { count } from "./hubModel";

const number = (value) => (typeof value === "number" ? value : 0);

/** What became of the rows so far (backend `progress_json`). */
const Counts = ({ job }) => {
  const progress = job.progress || {};
  const nearly = job.options?.dedupe?.near || number(progress.duplicates_near) > 0;
  const rows = [
    ["Rows saved", "accepted"],
    ["Rows fetched", "fetched"],
    ["Left out by your filters", "filtered"],
    ["Already imported before", "already_imported"],
    ["Duplicates: the same text", "duplicates_exact"],
    nearly && ["Duplicates: nearly the same text", "duplicates_near"],
    ["Could not be saved", "errors"],
    number(progress.cut_long) > 0 && ["Long values cut", "cut_long"],
    number(progress.replaced_characters) > 0 && ["Unreadable characters replaced", "replaced_characters"],
  ].filter(Boolean);
  return (
    <Facts>
      {rows.map(([name, key]) => (
        <Fact key={key} name={name}>
          {count(number(progress[key]))}
        </Fact>
      ))}
    </Facts>
  );
};

Counts.propTypes = {
  job: PropTypes.shape({ progress: PropTypes.object, options: PropTypes.object }).isRequired,
};

/** Step 7: where the import stands, what it did, and what to do with the dataset now. */
const ImportProgress = ({ datasetId, title, task }) => {
  const heading = useRef(null);
  // Start was pressed: the focus comes here, so that where the import stands is read out
  useEffect(() => {
    if (task.phase === "sending") heading.current.focus();
  }, [task.phase]);

  const { job, phase } = task;
  const progress = job?.progress || {};
  const ended = ["done", "failed", "cancelled"].includes(phase);
  const saved = number(progress.accepted);
  const short = phase === "done" && number(progress.found) < number(progress.requested);

  return (
    <Box component="section" aria-labelledby="hub-import" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 4 }}>
      <Typography ref={heading} id="hub-import" tabIndex={-1} component="h2" variant="h5" sx={{ fontWeight: 700, mb: 2 }}>
        {title}
      </Typography>
      <JobStatus kind="import" task={task} returnFocus={heading} />
      {phase === "failed" && saved > 0 && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          Rows saved before it failed stay in the dataset.
        </Typography>
      )}
      {phase === "active" && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          The import goes on if you leave this page.
        </Typography>
      )}
      {job && (
        <Box sx={{ mt: 2 }}>
          <Counts job={job} />
        </Box>
      )}
      {short && (
        <Typography variant="body2" sx={{ mb: 1 }}>
          {count(number(progress.found))} of the {count(number(progress.requested))} rows asked for were found.
        </Typography>
      )}
      {ended && saved > 0 && (
        <>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mt: 2 }}>
            <Button component={Link} to={`/datasets/${datasetId}`} variant="contained">
              Open the dataset's items
            </Button>
            <Button
              component={Link}
              to={`/annotation-schema/new?dataset=${datasetId}`}
              variant="outlined"
              aria-describedby="hub-project-note"
            >
              Create a project from this dataset
            </Button>
          </Box>
          <Typography id="hub-project-note" variant="body2" sx={{ mt: 1, maxWidth: "70ch" }}>
            This opens the form builder with this dataset's columns. Saving the form as a project is not built yet.
          </Typography>
        </>
      )}
    </Box>
  );
};

ImportProgress.propTypes = {
  datasetId: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  task: PropTypes.shape({ phase: PropTypes.string.isRequired, job: PropTypes.object }).isRequired,
};

export default ImportProgress;
