/**
 * The download and the export of a project with custom questions, in the Advanced tab of its settings. Both are for
 * the organisation's owner and admins, as on the server. What happened stays on the page, with the tasks that were
 * left out. Give both a `key` of the project id, so a result never shows under another project.
 */
import React, { useRef, useState } from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button, Typography } from "@mui/material";
import DownloadCustomProjectAPI from "../../../../redux/actions/api/ProjectDetails/DownloadCustomProject";
import GetExportProjectButtonAPI from "../../../../redux/actions/api/ProjectDetails/GetExportProject";
import userRole from "../../../../utils/UserMappedByRole/Roles";
import CustomButton from "../../component/common/Button";
import { readAnswers, saveFile } from "./answerDownload";

const mayTakeAnswers = (role) => role === userRole.OrganizationOwner || role === userRole.Admin;

const LEFT_OUT = [
  ["withoutFinalAnswer", "finished task with no final answer", "finished tasks with no final answer"],
  ["withdrawn", "task of a withdrawn record", "tasks of withdrawn records"],
  ["withoutRecord", "task with no readable record", "tasks with no readable record"],
];

function LeftOut({ counts }) {
  // a count the server did not send is not known, which is not the same as none
  if (LEFT_OUT.some(([key]) => counts[key] === null)) return null;
  const listed = LEFT_OUT.filter(([key]) => counts[key] > 0);
  if (!listed.length) return <Box>No finished task was left out.</Box>;
  return (
    <>
      <Box id="left-out-title">Left out of the file:</Box>
      <Box component="ul" aria-labelledby="left-out-title" sx={{ m: 0, pl: 2.5 }}>
        {listed.map(([key, one, many]) => (
          <li key={key}>
            {counts[key]} {counts[key] === 1 ? one : many}
          </li>
        ))}
      </Box>
    </>
  );
}

LeftOut.propTypes = { counts: PropTypes.object.isRequired };

const WRAPPED = { textAlign: "left", overflowWrap: "anywhere" };

export function DownloadAnswers({ projectId, role }) {
  const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);
  const sending = useRef(false);
  const allowed = mayTakeAnswers(role);

  const download = async (type) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(type);
    setResult(null);
    try {
      const answer = await readAnswers(
        new DownloadCustomProjectAPI(projectId, type),
        type,
        `project-${projectId}-answers.${type.toLowerCase()}`
      );
      if (answer.blob) saveFile(answer.blob, answer.name);
      setResult(answer);
    } catch (error) {
      setResult({ message: "The file could not be saved." });
    } finally {
      sending.current = false;
      setBusy(null);
    }
  };

  return (
    <Box component="section" aria-labelledby="download-answers-title" sx={WRAPPED}>
      <Typography id="download-answers-title" component="h2" variant="h6">
        Download answers
      </Typography>
      <Typography variant="body2" sx={{ mb: 1.5 }}>
        One row for each finished task. Use JSONL if you need the positions of marked text.
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        {["JSONL", "CSV"].map((type) => (
          <Button
            key={type}
            variant="contained"
            sx={{ flex: "1 1 8rem", borderRadius: 3, py: 1.5, "&[aria-disabled=true]": { opacity: 0.7 } }}
            disabled={!allowed}
            // not `disabled` while busy: that would take the focus away from the keyboard
            aria-disabled={!allowed || Boolean(busy)}
            onClick={() => download(type)}
          >
            {busy === type ? `Downloading ${type}…` : `Download ${type}`}
          </Button>
        ))}
      </Box>
      {!allowed && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          Only the organisation&apos;s owner and admins can download or export the answers.
        </Typography>
      )}
      {result?.blob && (
        <Alert role="status" severity="success" sx={{ mt: 1.5 }}>
          <Box>
            Saved {result.name} with {result.rows} {result.rows === 1 ? "row" : "rows"}, one per finished task.
          </Box>
          <LeftOut counts={result.leftOut} />
        </Alert>
      )}
      {result && !result.blob && (
        <Alert severity={result.empty ? "info" : "error"} sx={{ mt: 1.5 }}>
          {result.message}
        </Alert>
      )}
    </Box>
  );
}

DownloadAnswers.propTypes = { projectId: PropTypes.string.isRequired, role: PropTypes.number };

export function ExportAnswers({ projectId, role }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const sending = useRef(false);
  const allowed = mayTakeAnswers(role);

  const exportAnswers = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setResult(null);
    const api = new GetExportProjectButtonAPI(projectId);
    try {
      const response = await fetch(api.apiEndPoint(), {
        method: "POST",
        body: JSON.stringify(api.getBody()),
        headers: api.getHeaders().headers,
      });
      const data = await response.json().catch(() => null);
      if (response.ok) {
        setResult({
          severity: data?.exported ? "success" : "info",
          message: data?.message || "The server answered without a message.",
          exported: data?.exported,
        });
      } else {
        setResult({
          severity: "error",
          message: data?.message || data?.detail || `The export could not be started (error ${response.status}).`,
        });
      }
    } catch (error) {
      setResult({ severity: "error", message: "The server could not be reached. The export may not have started." });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Box sx={WRAPPED}>
      <CustomButton
        sx={{ borderRadius: 3, width: "100%", "&[aria-disabled=true]": { opacity: 0.7 } }}
        disabled={!allowed}
        aria-disabled={!allowed || busy}
        onClick={exportAnswers}
        label="Export Project into Dataset"
      />
      {result && (
        <Alert role={result.severity === "error" ? "alert" : "status"} severity={result.severity} sx={{ mt: 1.5 }}>
          <Box>{result.message}</Box>
          {result.exported > 0 && <Box>Tasks being written to the dataset: {result.exported}.</Box>}
        </Alert>
      )}
    </Box>
  );
}

ExportAnswers.propTypes = { projectId: PropTypes.string.isRequired, role: PropTypes.number };
