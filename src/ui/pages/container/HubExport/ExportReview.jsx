import React, { useId, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Alert, AlertTitle, Box, Button, LinearProgress, Typography } from "@mui/material";
import { PrivateCopyAPI } from "../../../../redux/actions/api/Hub/HubExportAPI";
import { tokens } from "../../../theme/tokens";
import { Fact, Facts } from "../HubImport/Facts";
import { saveFile } from "../Project/answerDownload";
import { ACTIVE, count, hasExpired, leftOutLines, placeOf, repoUrl, standingOf, warningsOf, when } from "./exportModel";
import { Lines, Part, Standing, headingStyle, textStyle } from "./parts";
import { openSafeUrl } from "../../../../utils/safeUrl";
import { Why, reachOf } from "./Licensing";
import Publication from "./Publication";
import Push from "./Push";

const WORKING = {
  queued: "Waiting for the build to start.",
  building: "Building the files.",
  pushing: "Sending to Hugging Face.",
};

/** The owner's words as the published form will hold them: plain text, whatever they look like. */
const FormText = ({ entries }) => (
  <Part title="Words from your form that go out">
    <Typography variant="body2" sx={{ ...textStyle, mb: 1 }}>
      Read them: names, links and notes to your team go out as written. The texts of the records and the written answers
      go out too and are not listed here.
    </Typography>
    <Box
      role="group"
      aria-label="Form text"
      tabIndex={0}
      sx={{
        p: 1.5,
        maxHeight: 320,
        overflowY: "auto",
        bgcolor: tokens.color.white,
        border: `1px solid ${tokens.color.water}`,
        borderRadius: tokens.radius.sm,
      }}
    >
      <Box component="dl" sx={{ m: 0 }}>
        {entries.map((entry) => (
          <Box key={entry.where} sx={{ mb: 1.5, "&:last-of-type": { mb: 0 } }}>
            <Typography component="dt" variant="caption" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
              {placeOf(entry.where)}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              <bdi>{entry.text}</bdi>
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  </Part>
);

FormText.propTypes = { entries: PropTypes.arrayOf(PropTypes.object).isRequired };

/** Who wrote what, with names. The server gives it to the organisation's owner only. */
const PrivateCopy = ({ id }) => {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const sending = useRef(false);

  const download = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setResult(null);
    const api = new PrivateCopyAPI(id);
    const name = `export-${id}-private.jsonl.gz`;
    try {
      const response = await fetch(api.apiEndPoint(), { headers: api.getHeaders().headers });
      if (response.ok) {
        saveFile(await response.blob(), name);
        setResult({ severity: "success", message: `Saved ${name}.` });
      } else {
        const data = await response.json().catch(() => null);
        setResult({
          severity: "error",
          message: data?.message || data?.detail || `The download failed (error ${response.status}).`,
        });
      }
    } catch (error) {
      setResult({ severity: "error", message: "The file could not be downloaded. Check your connection." });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Part title="Your private copy">
      <Typography variant="body2" sx={{ ...textStyle, mb: 1.5 }}>
        Says who wrote and checked each row, with names and unchanged answers. It is for you only and never goes to
        Hugging Face. Keep it somewhere safe.
      </Typography>
      <Button
        variant="outlined"
        aria-disabled={busy}
        onClick={download}
        sx={{ width: { xs: "100%", sm: "auto" } }}
      >
        {busy ? "Downloading…" : "Download the private copy"}
      </Button>
      {result && (
        <Alert role={result.severity === "error" ? "alert" : "status"} severity={result.severity} sx={{ mt: 1.5 }}>
          <bdi>{result.message}</bdi>
        </Alert>
      )}
    </Part>
  );
};

PrivateCopy.propTypes = { id: PropTypes.number.isRequired };

/** What a finished build reports, to be read before anything could go out. */
const Report = ({ job }) => {
  const { report, manifest } = job;
  const leftOutTitle = useId();
  const warnings = warningsOf(job);
  const lines = leftOutLines(report, job.options);
  const contactsOff = manifest?.contact_removal?.on === false;
  const cannotCatch = manifest?.contact_removal?.cannot_catch || [];
  const credits = manifest?.credits || [];
  const { licensing } = report;

  return (
    <>
      {warnings.length > 0 && (
        <Alert severity="warning" icon={false} sx={{ mt: 2 }}>
          <AlertTitle>Read before this goes anywhere</AlertTitle>
          <Lines lines={warnings} />
        </Alert>
      )}

      <Part title="What is in it">
        <Facts>
          <Fact name="Rows">
            {count(report.rows)} {report.rows === 1 ? "row" : "rows"}
          </Fact>
          <Fact name="Names to credit">{credits.length ? <bdi>{credits.join(", ")}</bdi> : "None"}</Fact>
          <Fact name="Contact removal">{contactsOff ? "Off: the texts go out as written" : "On"}</Fact>
        </Facts>
      </Part>

      <Part title="What was left out">
        {/* the heading above names the list as well as the part */}
        <Box id={leftOutTitle} sx={{ display: "none" }}>
          What was left out
        </Box>
        {lines.length ? (
          <Lines lines={lines} labelledBy={leftOutTitle} />
        ) : (
          <Typography variant="body2">No finished task, field or contact was left out.</Typography>
        )}
        {!contactsOff && cannotCatch.length > 0 && (
          <Box component="details" sx={{ mt: 1.5 }}>
            <Typography component="summary" variant="body2" sx={{ cursor: "pointer", fontWeight: 700 }}>
              What contact removal cannot catch
            </Typography>
            <Box sx={{ mt: 1 }}>
              <Lines lines={cannotCatch} />
            </Box>
          </Box>
        )}
      </Part>

      <FormText entries={report.form_text} />

      <Part title="Licence and visibility">
        <Facts>
          <Fact name="Licence">{licensing.license || "None stated: private only"}</Fact>
          <Fact name="Visibility">{reachOf(licensing.visibility)}</Fact>
        </Facts>
        {!licensing.license && (
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 1 }}>
            Private only.
          </Typography>
        )}
        <Why licensing={licensing} />
      </Part>
    </>
  );
};

Report.propTypes = { job: PropTypes.object.isRequired };

/** One export: where it stands, what it holds once built, and where it went. */
const ExportReview = ({ job, owner, onTake, onReload, onNewName }) => {
  const working = ACTIVE.includes(job.state);
  const expired = hasExpired(job);
  const { consent, stale = [] } = job;
  // a server from before publishing sends no `publish`: then nothing about sending or publishing is shown
  const routes = Boolean(job.publish);
  const pushed = job.state === "pushed";
  const everOut = job.publications?.length > 0 || (job.repository_visibility || "private") !== "private";
  const sendable = routes && job.state === "built" && !expired && stale.length === 0;

  return (
    <Box>
      <Typography component="h3" sx={{ ...headingStyle, fontSize: "1.375rem", overflowWrap: "anywhere" }}>
        <bdi>{job.repo_id}</bdi>
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 2, mt: 0.5 }}>
        <Typography variant="body2" component="span">
          <Standing standing={standingOf(job)} />
        </Typography>
        <Typography variant="body2" component="span">
          Asked for {when(job.created_at)}
        </Typography>
      </Box>
      <Box role="status">
        {working && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {WORKING[job.state]} You can close this window; the export goes on.
          </Typography>
        )}
      </Box>
      {working && <LinearProgress aria-label={WORKING[job.state]} sx={{ mt: 1 }} />}
      {job.state === "built" && job.error_message && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {/* the server cannot always tell whether the files arrived: its words say what it knows */}
          <AlertTitle>The last push was not confirmed</AlertTitle>
          <bdi>{job.error_message}</bdi>
          <Box>
            <Button
              variant="outlined"
              onClick={() => openSafeUrl(repoUrl(job.repo_id))}
              sx={{ width: { xs: "100%", sm: "auto" }, mt: 1 }}
            >
              Look at the repository on Hugging Face
            </Button>
          </Box>
        </Alert>
      )}
      {job.state === "failed" && (
        <Alert severity="error" sx={{ mt: 2 }}>
          <AlertTitle>The export could not be built</AlertTitle>
          <bdi>{job.error_message || "The server gave no reason."}</bdi>
        </Alert>
      )}
      {stale.length > 0 && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          <AlertTitle>This export may no longer go out</AlertTitle>
          <Lines lines={stale} />
        </Alert>
      )}
      {expired && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          The built files expired on {when(job.files_until)}. Build the export again before it can go anywhere. What is
          written below is what that build held.
        </Alert>
      )}
      {!expired && job.state === "built" && job.files_until && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          The built files are kept until {when(job.files_until)}.
          {!job.error_message && !job.version && " Nothing has been sent to Hugging Face."}
        </Typography>
      )}

      {/* where it went comes first; for a built one, what it holds comes before sending it */}
      {routes && (pushed || everOut) && (
        <Publication job={job} owner={owner} onTake={onTake} onReload={onReload} onNewName={onNewName} />
      )}

      {job.report && <Report job={job} />}

      {consent && (
        <Part title="Consent">
          <Typography variant="body2" sx={textStyle}>
            {consent.statement}
          </Typography>
          <Typography variant="body2" sx={{ ...textStyle, mt: 0.5, fontWeight: 700 }}>
            Confirmed by <bdi>{consent.confirmed_by || "a deleted account"}</bdi> on {when(consent.confirmed_at)}
          </Typography>
        </Part>
      )}

      {sendable && <Push job={job} onTake={onTake} onReload={onReload} />}

      {owner && job.has_private_copy && <PrivateCopy id={job.id} />}
    </Box>
  );
};

ExportReview.propTypes = {
  job: PropTypes.object.isRequired,
  owner: PropTypes.bool.isRequired,
  onTake: PropTypes.func.isRequired,
  onReload: PropTypes.func.isRequired,
  onNewName: PropTypes.func.isRequired,
};

export default ExportReview;
