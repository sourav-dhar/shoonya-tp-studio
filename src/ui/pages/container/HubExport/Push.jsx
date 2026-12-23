/** Sending a built export into its private repository (card P5-4b): the organisation's owner or an Admin. */
import React, { useRef, useState } from "react";
import PropTypes from "prop-types";
import { Alert, AlertTitle, Box, Button, LinearProgress, Typography } from "@mui/material";
import { PushExportAPI } from "../../../../redux/actions/api/Hub/HubExportAPI";
import callApi from "../AnnotationSchema/callApi";
import { Part, textStyle } from "./parts";
import { PATIENCE, messageOf } from "./useExports";

const Push = ({ job, onTake, onReload }) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const sending = useRef(false);
  const opened = job.repository_visibility !== "private";

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const answer = await callApi(new PushExportAPI(job.id), PATIENCE);
    sending.current = false;
    setBusy(false);
    if (answer.status === 202 && answer.data?.state) {
      onTake(answer.data);
      return;
    }
    // no answer, an accepted one that could not be read, or the server's own failure: it may have been asked for
    setProblem(
      answer.status === 0 || answer.ok || answer.status >= 500
        ? {
            unsure: true,
            title: "It is not known whether the push was started",
            message: `${messageOf(answer)} Look at where this export stands before trying again.`,
          }
        : { title: "Nothing was sent", message: messageOf(answer) }
    );
    onReload();
  };

  return (
    <Part title="Send to Hugging Face">
      <Typography variant="body2" sx={{ ...textStyle, mb: 1.5 }}>
        Puts this version into the {!opened && "private "}repository <bdi>{job.repo_id}</bdi>
        {!opened && ", which only members of its namespace can see"}. This window cannot delete a repository or take a version out of its history.
      </Typography>
      {opened && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          This repository has been opened to others, or may have been, so nothing more can be sent into it unless it is
          private again on Hugging Face. Otherwise build the export under a new repository name.
        </Alert>
      )}
      {problem && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          <AlertTitle>{problem.title}</AlertTitle>
          <bdi>{problem.message}</bdi>
          {problem.unsure && (
            <Box>
              <Button variant="outlined" onClick={onReload} sx={{ width: { xs: "100%", sm: "auto" }, mt: 1 }}>
                Check again
              </Button>
            </Box>
          )}
        </Alert>
      )}
      {busy && <LinearProgress aria-label="Asking to send" sx={{ mb: 1.5 }} />}
      <Box>
        <Button variant="contained" aria-disabled={busy} onClick={send} sx={{ width: { xs: "100%", sm: "auto" } }}>
          Send to a private repository
        </Button>
      </Box>
    </Part>
  );
};

Push.propTypes = {
  job: PropTypes.object.isRequired,
  onTake: PropTypes.func.isRequired,
  onReload: PropTypes.func.isRequired,
};

export default Push;
