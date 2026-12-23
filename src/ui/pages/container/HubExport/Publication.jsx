/**
 * Who can see the repository of a sent version, what came of the publications asked for, and, for the organisation's
 * owner, the way to make it gated or public (card P5-4b). There is no unpublish.
 */
import React, { useState } from "react";
import PropTypes from "prop-types";
import { Alert, AlertTitle, Box, Button, LinearProgress, Typography } from "@mui/material";
import { openSafeUrl } from "../../../../utils/safeUrl";
import { Fact, Facts } from "../HubImport/Facts";
import PublishDialog from "./PublishDialog";
import { VISIBILITY, offeredOf, pendingOf, repoUrl, visibilityOf, when } from "./exportModel";
import { Lines, Part, Standing, textStyle } from "./parts";

/** How `hub/export_publish.py` starts the blocker about what earlier versions of a repository hold. */
const HISTORY = "The history of this repository holds";

const fullWidth = { width: { xs: "100%", sm: "auto" } };

/** What the owner may do with this version now. */
const Controls = ({ job, onPublish, onNewName }) => {
  if (job.repository_visibility === "public") {
    return (
      <Typography variant="body2" sx={textStyle}>
        It is published. There is no unpublish here.
      </Typography>
    );
  }
  const { blockers = [], license } = job.publish;
  const offered = offeredOf(job);
  if (job.repository_visibility === "gated" && !offered.length && !blockers.length) {
    return (
      <Typography variant="body2" sx={textStyle}>
        It is gated, and this version cannot be made public. There is no unpublish here.
      </Typography>
    );
  }
  return (
    <>
      <Typography variant="body2" sx={{ ...textStyle, mb: 1.5 }}>
        Hugging Face keeps every earlier version of a repository, and whoever can see the repository can see them all.
        If an earlier version holds something this one leaves out or has changed, this one cannot be published: build it
        again under a new repository name and publish that one.
      </Typography>
      {blockers.length > 0 ? (
        <Alert severity="warning">
          <AlertTitle>This version cannot be published</AlertTitle>
          <Lines lines={blockers} />
          {blockers.some((blocker) => blocker.startsWith(HISTORY)) && (
            <Button variant="outlined" onClick={onNewName} sx={{ ...fullWidth, mt: 1 }}>
              Build under a new name
            </Button>
          )}
        </Alert>
      ) : (
        license &&
        offered.length > 0 && (
          <Button variant="outlined" onClick={onPublish} sx={fullWidth}>
            Publish…
          </Button>
        )
      )}
    </>
  );
};

Controls.propTypes = {
  job: PropTypes.object.isRequired,
  onPublish: PropTypes.func.isRequired,
  onNewName: PropTypes.func.isRequired,
};

const Publication = ({ job, owner, onTake, onReload, onNewName }) => {
  const [asking, setAsking] = useState(false);
  /** `{ message, visibility }` when it is not known whether that publication was started */
  const [unsure, setUnsure] = useState(null);
  const visibility = visibilityOf(job);
  const pending = pendingOf(job);
  const latest = job.publications?.[0];
  const pushed = job.state === "pushed";

  const done = (answered) => {
    setAsking(false);
    setUnsure(null);
    onTake(answered);
  };
  const notKnown = (message, asked) => {
    setAsking(false);
    setUnsure({ message, visibility: asked });
    onReload();
  };

  return (
    <Part title="Who can see the repository">
      <Typography variant="body1" component="p">
        <Standing standing={visibility} />
      </Typography>
      <Typography variant="body2" sx={{ ...textStyle, mb: 1.5 }}>
        {!pending && visibility !== VISIBILITY.unknown && `${visibility.says} `}This is as last set from here: someone with access on
        Hugging Face can change it there.
      </Typography>

      {visibility === VISIBILITY.unknown && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          <AlertTitle>This repository may be public</AlertTitle>
          A publication failed and the repository could not be seen closed again. Open it on Hugging Face and check who
          can see it.
        </Alert>
      )}

      {pending && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          <AlertTitle>Publishing as {pending.visibility} is under way</AlertTitle>
          Asked for by <bdi>{pending.requested_by || "a deleted account"}</bdi> on {when(pending.requested_at)}. It
          cannot be cancelled, and an exclusion or a withdrawal made now may not stop it. The repository may already
          have changed.
          <LinearProgress aria-label="Publishing" sx={{ mt: 1 }} />
        </Alert>
      )}
      {/* gone once the repository is what was asked for */}
      {unsure && !pending && unsure.visibility !== job.repository_visibility && (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          <AlertTitle>It is not known whether this will be published</AlertTitle>
          <bdi>{unsure.message}</bdi> This does not prove that nothing will be published. Look at who can see the repository,
          here and on Hugging Face, before asking again.
          <Box>
            <Button variant="outlined" onClick={onReload} sx={{ ...fullWidth, mt: 1 }}>
              Check again
            </Button>
          </Box>
        </Alert>
      )}
      {latest?.state === "failed" && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          <AlertTitle>The last publication is recorded as failed</AlertTitle>
          <bdi>{latest.error_message || "The server gave no reason."}</bdi>
          {latest.may_be_public && " The repository may be open: check it on Hugging Face."}
        </Alert>
      )}

      {pushed && (
        <Facts>
          <Fact name="Version">
            <bdi>{job.tag}</bdi>
          </Fact>
          <Fact name="Commit">
            <bdi>{(job.commit_sha || "").slice(0, 12)}</bdi>
          </Fact>
          <Fact name="Sent">{when(job.pushed_at)}</Fact>
        </Facts>
      )}
      <Button variant="outlined" onClick={() => openSafeUrl(repoUrl(job.repo_id))} sx={{ ...fullWidth, mb: 1.5 }}>
        Open on Hugging Face
      </Button>

      {pushed && !owner && (
        <Typography variant="body2" sx={textStyle}>
          Only the organisation&apos;s owner can publish this version.
        </Typography>
      )}
      {pushed && owner && !pending && (
        <Controls job={job} onPublish={() => setAsking(true)} onNewName={() => onNewName(job.repo_id)} />
      )}

      {asking && (
        <PublishDialog
          job={job}
          onClose={() => setAsking(false)}
          onDone={done}
          onUnsure={notKnown}
          onRefused={onReload}
          onFresh={onTake}
        />
      )}
    </Part>
  );
};

Publication.propTypes = {
  job: PropTypes.object.isRequired,
  owner: PropTypes.bool.isRequired,
  onTake: PropTypes.func.isRequired,
  onReload: PropTypes.func.isRequired,
  onNewName: PropTypes.func.isRequired,
};

export default Publication;
