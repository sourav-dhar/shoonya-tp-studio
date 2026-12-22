import React, { useCallback, useLayoutEffect, useRef } from "react";
import PropTypes from "prop-types";
import { Alert, AlertTitle, Box, Button, LinearProgress, Typography } from "@mui/material";

const WORDS = {
  check: {
    sending: "Sending the check.",
    queued: "Waiting for the check to start.",
    running: "Checking the repository.",
    cancel_requested: "Cancelling the check.",
    done: "The repository is checked. Choose a subset below.",
    cancelled: "The check was cancelled. Nothing was kept.",
    cancel: "Cancel the check",
    again: "Check again.",
  },
  preview: {
    sending: "Asking for the preview.",
    queued: "Waiting for the preview to start.",
    running: "Reading the first rows.",
    cancel_requested: "Cancelling the preview.",
    done: "The preview is ready.",
    cancelled: "The preview was cancelled. Nothing was kept.",
    cancel: "Cancel the preview",
    again: "Ask for the preview again.",
  },
  import: {
    sending: "Starting the import.",
    queued: "Waiting for the import to start.",
    running: "Importing.",
    cancel_requested: "Cancelling the import. Rows already saved stay in the dataset.",
    done: "The import is finished.",
    cancelled: "The import was cancelled. Rows already saved stay in the dataset.",
    cancel: "Cancel the import",
    again: "The dataset's items show what arrived.",
    slow: "A large sample takes a long time. You can keep waiting or cancel.",
  },
};

/**
 * Cancel goes away when the job ends. If it had the focus then, the focus goes to the button that started the job
 * and does not fall back to the top of the page.
 */
const CancelButton = ({ onClick, returnFocus, children }) => {
  const own = useRef(null);
  // read when it is needed, not when the effect runs: the button to return to is the one on the page then
  const giveBack = useCallback(() => returnFocus.current?.focus(), [returnFocus]);
  useLayoutEffect(() => {
    const element = own.current;
    // runs while the element is still in the page
    return () => {
      if (document.activeElement === element) giveBack();
    };
  }, [giveBack]);
  return (
    <Button ref={own} variant="outlined" onClick={onClick}>
      {children}
    </Button>
  );
};

CancelButton.propTypes = {
  onClick: PropTypes.func.isRequired,
  returnFocus: PropTypes.shape({ current: PropTypes.object }).isRequired,
  children: PropTypes.node.isRequired,
};

/**
 * Where a job stands: a live line that is always there (so that what appears in it is announced), what went wrong,
 * and Cancel while there is something to cancel.
 */
const JobStatus = ({ kind, task, doneLine, returnFocus }) => {
  const words = { ...WORDS[kind], ...(doneLine && { done: doneLine }) };
  const { phase, job, refusal, cancelError, unreachable, slow } = task;
  const waiting = phase === "sending" || phase === "active";
  const line = waiting ? words[phase === "sending" ? "sending" : job.state] || words.running : words[phase];
  return (
    <Box sx={{ mt: 2, "&:empty": { mt: 0 } }}>
      <Box role="status">
        {line && <Typography variant="body2">{line}</Typography>}
        {unreachable && waiting && (
          <Typography variant="body2">The state of the job could not be read. Trying again.</Typography>
        )}
        {slow && waiting && (
          <Typography variant="body2">
            {words.slow || "This is taking longer than usual. You can keep waiting or cancel."}
          </Typography>
        )}
      </Box>
      {waiting && <LinearProgress aria-label={line} sx={{ my: 1 }} />}
      {task.busy && job && (
        <CancelButton onClick={task.cancel} returnFocus={returnFocus}>
          {words.cancel}
        </CancelButton>
      )}
      {cancelError && waiting && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {cancelError}
        </Alert>
      )}
      {phase === "refused" && (
        <Alert severity={refusal.title ? "warning" : "error"}>
          {refusal.title && <AlertTitle>{refusal.title}</AlertTitle>}
          <bdi>{refusal.message}</bdi>
        </Alert>
      )}
      {phase === "failed" && (
        <Alert severity="error">
          <bdi>{job.error_message || "The job failed."}</bdi>
        </Alert>
      )}
      {phase === "lost" && <Alert severity="error">This job can no longer be read. {words.again}</Alert>}
    </Box>
  );
};

JobStatus.propTypes = {
  kind: PropTypes.oneOf(["check", "preview", "import"]).isRequired,
  task: PropTypes.shape({
    phase: PropTypes.string.isRequired,
    job: PropTypes.object,
    refusal: PropTypes.object,
    cancelError: PropTypes.string,
    unreachable: PropTypes.bool,
    slow: PropTypes.bool,
    busy: PropTypes.bool,
  }).isRequired,
  /** what to say of a finished job, when the usual line would promise what is not there */
  doneLine: PropTypes.string,
  /** the button that started the job */
  returnFocus: PropTypes.shape({ current: PropTypes.object }).isRequired,
};

export default JobStatus;
