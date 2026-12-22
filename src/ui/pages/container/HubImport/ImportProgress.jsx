import React, { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { Alert, Box, Button, Typography } from "@mui/material";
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
    ["Left out by the filters", "filtered"],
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

/** Whose rows these are: an import that is followed may be a colleague's. Text from Hugging Face. */
const Reading = ({ job }) => {
  const started = job.created_at ? new Date(job.created_at) : null;
  return (
    <Facts>
      <Fact name="Reading from">
        <bdi>{job.repo_id}</bdi>: <bdi>{job.config}</bdi>, <bdi>{job.split}</bdi>
      </Fact>
      {started && !Number.isNaN(started.getTime()) && <Fact name="Started">{started.toLocaleString("en-GB")}</Fact>}
    </Facts>
  );
};

Reading.propTypes = {
  job: PropTypes.shape({
    repo_id: PropTypes.string,
    config: PropTypes.string,
    split: PropTypes.string,
    created_at: PropTypes.string,
  }).isRequired,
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
      {task.note && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          <bdi>{task.note}</bdi> It may not be yours: check what it reads before you cancel it.
        </Alert>
      )}
      {job && (
        <Box sx={{ mb: 1 }}>
          <Reading job={job} />
        </Box>
      )}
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
  task: PropTypes.shape({ phase: PropTypes.string.isRequired, job: PropTypes.object, note: PropTypes.string })
    .isRequired,
};

export default ImportProgress;
