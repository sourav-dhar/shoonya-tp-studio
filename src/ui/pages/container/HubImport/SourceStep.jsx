import React, { useRef, useState } from "react";
import PropTypes from "prop-types";
import { Box, Button, TextField, Typography } from "@mui/material";
import JobStatus from "./JobStatus";
import Section from "./Section";
import { configsOf, count, licenceUnknown, repoIdOk, revisionOk } from "./hubModel";

const Fact = ({ name, children }) => (
  <>
    <Typography component="dt" variant="body2" sx={{ fontWeight: 700 }}>
      {name}
    </Typography>
    <Typography component="dd" variant="body2" sx={{ m: 0, minWidth: 0, overflowWrap: "anywhere" }}>
      {children}
    </Typography>
  </>
);

Fact.propTypes = { name: PropTypes.string.isRequired, children: PropTypes.node.isRequired };

const plural = (number, word) => `${count(number)} ${word}${number === 1 ? "" : "s"}`;

/** What the check found. Everything here was written on Hugging Face: text only, each value in its own direction. */
const Found = ({ repo, inspect }) => {
  const access = [inspect.private && "Private", inspect.gated && "Gated"].filter(Boolean);
  const splits = inspect.splits || [];
  return (
    <>
      <Box
        component="dl"
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "10rem minmax(0, 1fr)" },
          columnGap: 2,
          rowGap: { xs: 0, sm: 1 },
          "& dd": { mb: { xs: 1, sm: 0 } },
        }}
      >
        <Fact name="Repository">
          <bdi>{repo}</bdi>
        </Fact>
        <Fact name="Licence">
          {licenceUnknown(inspect.license) ? (
            <Box component="span" sx={{ color: "error.main", fontWeight: 700 }}>
              {inspect.license ? (
                <>
                  <bdi>{inspect.license}</bdi>: the licence is not known. Use the data only for private use.
                </>
              ) : (
                "No licence is stated. Use the data only for private use."
              )}
            </Box>
          ) : (
            <bdi>{inspect.license}</bdi>
          )}
        </Fact>
        <Fact name="Access">{access.length ? access.join(", ") : "Public"}</Fact>
        <Fact name="Commit">{inspect.revision_sha}</Fact>
        {inspect.viewer && (
          <Fact name="Subsets">
            {plural(configsOf(splits).size, "config")}, {plural(splits.length, "split")}
          </Fact>
        )}
      </Box>
      {access.length > 0 && (
        <Typography variant="body2" sx={{ mb: 1 }}>
          Private and gated repositories cannot be read yet.
        </Typography>
      )}
      {!inspect.viewer && (
        <Typography variant="body2">
          Hugging Face's dataset viewer cannot read this repository, so it cannot be imported yet. The viewer reads
          only the latest version of the main branch: if you named a revision, try without it.
        </Typography>
      )}
    </>
  );
};

Found.propTypes = { repo: PropTypes.string.isRequired, inspect: PropTypes.object.isRequired };

/**
 * Step 1: the repository and, if wanted, a branch, tag or commit of it. `onEdit` drops what was found for the
 * earlier words; `onCheck` gets the trimmed words once they are of the server's shape.
 */
const SourceStep = ({ source, onEdit, onCheck, task }) => {
  const [tried, setTried] = useState(false);
  const button = useRef(null);
  const repoInput = useRef(null);
  const revisionInput = useRef(null);
  const repoId = source.repoId.trim();
  const revision = source.revision.trim();
  const repoError = tried && !repoIdOk(repoId);
  const revisionError = tried && Boolean(revision) && !revisionOk(revision);
  const inspect = task.phase === "done" ? task.job.inspect : null;

  const submit = (event) => {
    event.preventDefault();
    if (task.busy) return;
    setTried(true);
    // the focus goes to the first field that is refused, so that its message is read out
    if (!repoIdOk(repoId)) repoInput.current.focus();
    else if (revision && !revisionOk(revision)) revisionInput.current.focus();
    else onCheck({ repoId, revision });
  };

  const field = (name, extra) => ({
    value: source[name],
    size: "small",
    fullWidth: true,
    // read-only, not disabled: it keeps the focus and can still be read
    inputProps: { readOnly: task.busy, autoCapitalize: "none", autoCorrect: "off", spellCheck: false, dir: "ltr" },
    onChange: (event) => onEdit({ ...source, [name]: event.target.value }),
    ...extra,
  });

  return (
    <Section id="hub-source" title="1. Repository">
      <Box component="form" noValidate onSubmit={submit} sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <TextField
          {...field("repoId")}
          inputRef={repoInput}
          id="hub-repo"
          label="Repository (owner/name)"
          required
          placeholder="HuggingFaceFW/fineweb-2"
          error={repoError}
          helperText={
            repoError
              ? "Write it as owner/name, with letters, digits, dot, underscore and hyphen. Not a link."
              : "As on the dataset's page on Hugging Face."
          }
        />
        <TextField
          {...field("revision")}
          inputRef={revisionInput}
          id="hub-revision"
          label="Revision (optional)"
          error={revisionError}
          helperText={
            revisionError ? "This is not a branch, tag or commit." : "A branch, tag or commit. Empty means the latest."
          }
        />
        <Box>
          {/* not `disabled` while busy: that would drop the keyboard focus */}
          <Button ref={button} type="submit" variant="contained" aria-disabled={task.busy}>
            Check
          </Button>
        </Box>
      </Box>
      <JobStatus
        kind="check"
        task={task}
        doneLine={inspect && !inspect.viewer ? "The repository is checked, but it cannot be imported." : undefined}
        returnFocus={button}
      />
      {inspect && (
        <Box sx={{ mt: 2 }}>
          <Found repo={task.job.repo_id} inspect={inspect} />
        </Box>
      )}
    </Section>
  );
};

SourceStep.propTypes = {
  source: PropTypes.shape({ repoId: PropTypes.string.isRequired, revision: PropTypes.string.isRequired }).isRequired,
  onEdit: PropTypes.func.isRequired,
  onCheck: PropTypes.func.isRequired,
  task: PropTypes.object.isRequired,
};

export default SourceStep;
