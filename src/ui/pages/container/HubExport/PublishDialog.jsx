/**
 * The confirmation before a sent version is made gated or public (card P5-4b; backend `hub/export_publish.py`). Only
 * the organisation's owner gets here. The statement and the licence go back exactly as the server gave them, and the
 * server is told that the report of what was removed was looked at. It is mounted only while it is open, so nothing
 * stays ticked.
 */
import React, { useId, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Radio,
  RadioGroup,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { AcknowledgeScrubAPI, PublishExportAPI } from "../../../../redux/actions/api/Hub/HubExportAPI";
import { openSafeUrl } from "../../../../utils/safeUrl";
import { tokens } from "../../../theme/tokens";
import callApi from "../AnnotationSchema/callApi";
import { count, offeredOf, pendingOf, repoUrl, warningsOf } from "./exportModel";
import { Check, Lines, Part, headingStyle, textStyle } from "./parts";
import { PATIENCE, messageOf } from "./useExports";

const CHOICES = {
  gated: {
    label: "Gated",
    says: "Anyone can see the page and the dataset card. Each person has to ask for the files and be approved on Hugging Face.",
  },
  public: { label: "Public", says: "Anyone can see and download it, without asking." },
};

const radioStyle = {
  alignItems: "flex-start",
  height: "auto",
  mr: 0,
  "& .MuiRadio-root": { mt: -1 },
  "& .MuiFormControlLabel-label": { fontSize: "0.875rem" },
};

/** The server's words about the scrub report name a request: said as something to do on this screen. */
const plain = (message) =>
  message.replace(
    /Look at the scrub report of this export first \([^)]*\)\./,
    "The server has no record that you looked at what was removed. Tick the box about personal data and try again."
  );

/** Everything the confirmations are about. When any of it changes, they are void. */
const shownOf = (job) =>
  JSON.stringify([
    job.state,
    job.repository_visibility,
    offeredOf(job),
    job.publish.license,
    job.publish.statement,
    job.publish.blockers,
    Boolean(pendingOf(job)),
  ]);

/** What the build removed as personal data, and what it cannot find. */
const Removed = ({ job }) => {
  const { email = 0, phone = 0 } = job.report?.contacts || {};
  const removal = job.manifest?.contact_removal || {};
  const warnings = warningsOf(job);
  return (
    <>
      <Typography variant="body2" sx={{ ...textStyle, mb: 1 }}>
        {removal.on === false
          ? "Contact removal was off: e-mail addresses and phone numbers go out as written."
          : `Taken out of the texts: ${count(email)} e-mail ${email === 1 ? "address" : "addresses"} and ${count(
              phone
            )} phone ${phone === 1 ? "number" : "numbers"}.`}
      </Typography>
      {removal.on !== false && removal.cannot_catch?.length > 0 && (
        <>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            What contact removal cannot catch
          </Typography>
          <Lines lines={removal.cannot_catch} />
        </>
      )}
      {warnings.length > 0 && (
        <>
          <Typography variant="body2" sx={{ fontWeight: 700, mt: 1 }}>
            Warnings of this export
          </Typography>
          <Lines lines={warnings} />
        </>
      )}
    </>
  );
};

Removed.propTypes = { job: PropTypes.object.isRequired };

const PublishDialog = ({ job, onClose, onDone, onUnsure, onRefused, onFresh }) => {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  const title = useId();
  const [picked, setPicked] = useState(null);
  const [seen, setSeen] = useState(false);
  /** the words that were ticked: a tick does not carry over to a new statement */
  const [agreed, setAgreed] = useState(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const sending = useRef(false);
  const shown = shownOf(job);
  const [basis, setBasis] = useState(shown);
  const [changed, setChanged] = useState(false);
  // never another choice under the same ticks: what was confirmed was confirmed about something else
  if (basis !== shown) {
    setBasis(shown);
    setPicked(null);
    setSeen(false);
    setAgreed(null);
    setTyped("");
    setChanged(true);
  }

  const { statement, license, blockers = [] } = job.publish;
  const offered = offeredOf(job);
  const preferred = offered.includes("gated") ? "gated" : offered[0];
  const visibility = offered.includes(picked) ? picked : preferred;
  const words = `${visibility}:${statement.text_version}:${statement.text}`;
  const named = typed === job.repo_id;
  const stopped = blockers.length > 0 || !visibility || !license || Boolean(pendingOf(job)) || basis !== shown;
  const blocked = stopped || !seen || agreed !== words || !named;

  // only the button asks: no form, so that Enter on a tick box or a choice cannot publish
  const publish = async () => {
    if (blocked || sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    setChanged(false);
    const stop = (heading, message) => {
      sending.current = false;
      setBusy(false);
      setProblem({ title: heading, message });
    };
    // the server asks for this person's own look at the report
    const looked = await callApi(new AcknowledgeScrubAPI(job.id), PATIENCE);
    if (looked.status !== 200 || !looked.data?.scrub_acknowledged) {
      stop(
        "Nothing was asked for",
        `It could not be recorded that you looked at the report. ${looked.status === 200 ? "" : messageOf(looked)}`
      );
      return;
    }
    // the look also brings the export as it is now: asked for only while it is still what was shown
    if (shownOf(looked.data) !== shown) {
      sending.current = false;
      setBusy(false);
      onFresh(looked.data);
      return;
    }
    const answer = await callApi(
      new PublishExportAPI(job.id, {
        confirm_repo_id: typed,
        visibility,
        license,
        attestation: { text_version: statement.text_version, text: statement.text },
      }),
      PATIENCE
    );
    if ([200, 202].includes(answer.status) && answer.data?.state) {
      onDone(answer.data);
    } else if (answer.status === 0 || answer.ok || answer.status >= 500) {
      // accepted with an answer that could not be read, no answer, or the server's own failure
      onUnsure(messageOf(answer), visibility);
    } else {
      stop(answer.status === 409 ? "This request was not accepted" : "Nothing was published", plain(messageOf(answer)));
      onRefused();
    }
  };

  const close = () => {
    if (!sending.current) onClose();
  };

  return (
    <Dialog
      open
      onClose={close}
      fullScreen={phone}
      fullWidth
      maxWidth="sm"
      scroll="paper"
      aria-labelledby={title}
      PaperProps={{
        sx: {
          bgcolor: tokens.color.paper,
          color: tokens.color.ink,
          borderRadius: phone ? 0 : tokens.radius.md,
          minWidth: 0,
          "& .MuiInputBase-input": { fontSize: "1rem" },
        },
      }}
    >
      <DialogTitle id={title} sx={{ ...headingStyle, fontSize: "1.375rem", px: { xs: 2, sm: 3 }, overflowWrap: "anywhere" }}>
        Publish <bdi>{job.repo_id}</bdi>
      </DialogTitle>
      <DialogContent sx={{ px: { xs: 2, sm: 3 } }}>
        <Alert severity="warning">
          <AlertTitle>There is no unpublish here</AlertTitle>
          Once you confirm, it cannot be cancelled, and this window cannot make the repository private again. What others
          have downloaded cannot be taken back. An exclusion or a withdrawal made in the minutes after you confirm may
          not stop it. You are publishing version {job.version} (<bdi>{job.tag}</bdi>); whoever can see the repository can
          see its earlier versions too.
        </Alert>

        <Part title="Who will be able to see it" level="h3">
          <RadioGroup aria-label="Visibility" value={visibility || ""} onChange={(event) => setPicked(event.target.value)}>
            {offered.map((choice) => (
              <FormControlLabel
                key={choice}
                value={choice}
                control={<Radio size="small" />}
                sx={radioStyle}
                label={
                  <Typography variant="body2" component="span" sx={{ ...textStyle, display: "block" }}>
                    <Box component="span" sx={{ fontWeight: 700 }}>
                      {CHOICES[choice]?.label || choice}
                    </Box>
                    . {CHOICES[choice]?.says}
                  </Typography>
                }
              />
            ))}
          </RadioGroup>
          <Typography variant="body2" sx={{ ...textStyle, mt: 1 }}>
            Licence:{" "}
            <Box component="span" sx={{ fontWeight: 700 }}>
              {license}
            </Box>
            . It is the one the dataset card of this version states.
          </Typography>
        </Part>

        <Part title="Read before you confirm" level="h3">
          <Typography variant="body2" sx={{ ...textStyle, mb: 1 }}>
            The dataset card is the front page of the repository. It goes out with the data.
          </Typography>
          <Button
            variant="outlined"
            onClick={() => openSafeUrl(repoUrl(job.repo_id))}
            sx={{ width: { xs: "100%", sm: "auto" }, mb: 2 }}
          >
            Read the dataset card on Hugging Face
          </Button>
          <Removed job={job} />
          <Box sx={{ mt: 1.5 }}>
            <Check
              checked={seen}
              onChange={(event) => setSeen(event.target.checked)}
              label="I have looked at what was removed as personal data"
            />
          </Box>
        </Part>

        <Part title="Confirm" level="h3">
          <Check
            checked={agreed === words}
            onChange={(event) => setAgreed(event.target.checked ? words : null)}
            label={statement.text}
          />
          <Typography variant="body2" sx={{ ...textStyle, mt: 2, mb: 1.5 }}>
            The name of the repository:{" "}
            <Box component="span" sx={{ fontWeight: 700 }}>
              <bdi>{job.repo_id}</bdi>
            </Box>
          </Typography>
          <TextField
            fullWidth
            size="small"
            label="Type the repository name to confirm"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            helperText={
              named ? "It matches." : typed ? "Not the same yet: capital letters count." : "With the part before the /."
            }
            inputProps={{ autoCapitalize: "none", autoCorrect: "off", autoComplete: "off", spellCheck: false }}
          />
        </Part>

        {changed && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            <AlertTitle>What you were shown has changed</AlertTitle>
            Your ticks and the typed name were cleared. Read it again and confirm again.
          </Alert>
        )}
        {blocked && !stopped && (
          <Typography variant="body2" sx={{ ...textStyle, mt: 2 }}>
            To publish, tick both boxes and type the name of the repository.
          </Typography>
        )}
        {blockers.length > 0 && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            <AlertTitle>This version cannot be published</AlertTitle>
            <Lines lines={blockers} />
          </Alert>
        )}
        {problem && (
          <Alert severity="error" sx={{ mt: 2 }}>
            <AlertTitle>{problem.title}</AlertTitle>
            <bdi>{problem.message}</bdi>
          </Alert>
        )}
        {busy && <LinearProgress aria-label="Asking to publish" sx={{ mt: 2 }} />}
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap", gap: 1, px: { xs: 2, sm: 3 }, py: 1.5 }}>
        <Button onClick={close} sx={{ flex: { xs: "1 1 100%", sm: "0 0 auto" } }}>
          {problem ? "Close" : job.repository_visibility === "private" ? "Keep it private" : "Close without publishing"}
        </Button>
        {/* `aria-disabled` and not `disabled`: the button keeps the keyboard's focus */}
        <Button
          type="button"
          onClick={publish}
          variant="contained"
          color="error"
          aria-disabled={blocked || busy}
          sx={{ flex: { xs: "1 1 100%", sm: "0 0 auto" }, ml: "0 !important", "&[aria-disabled=true]": { opacity: 0.6 } }}
        >
          Publish as {visibility || "gated"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

PublishDialog.propTypes = {
  job: PropTypes.object.isRequired,
  onClose: PropTypes.func.isRequired,
  onDone: PropTypes.func.isRequired,
  onUnsure: PropTypes.func.isRequired,
  onRefused: PropTypes.func.isRequired,
  onFresh: PropTypes.func.isRequired,
};

export default PublishDialog;
