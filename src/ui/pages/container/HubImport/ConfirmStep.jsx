import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button, Typography } from "@mui/material";
import { Fact, Facts, Licence } from "./Facts";
import Section from "./Section";
import { Tick } from "./fields";
import { count } from "./hubModel";
import { isKept, keyOf } from "./importModel";

/** Step 6: what will be imported, under which licence, and the one button that starts it. */
const ConfirmStep = ({ form, job, license, acknowledged, onAcknowledge, problems, running, onStart }) => {
  const keys = form.columns.filter((column) => isKept(column, form.text)).map((column) => keyOf(column, form.text));
  const rows = /^\d+$/.test(form.rowCap) ? count(Number(form.rowCap)) : form.rowCap;
  return (
    <Section id="hub-confirm" title="6. Confirm and start">
      <Facts>
        <Fact name="From">
          <bdi>{job.repo_id}</bdi>: <bdi>{job.config}</bdi>, <bdi>{job.split}</bdi>, commit{" "}
          {job.revision_sha.slice(0, 12)}
        </Fact>
        <Fact name="Rows">Up to {rows}</Fact>
        <Fact name="Columns">
          {keys.length} kept: {keys.join(", ")}
        </Fact>
        <Fact name="Language">{form.language || "Not chosen yet"}</Fact>
        <Fact name="Licence">
          <Licence license={license} />
        </Fact>
      </Facts>
      <Typography variant="body2" sx={{ my: 1 }}>
        The source's licence is stored with every row.
      </Typography>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-start" }}>
        <Tick
          checked={acknowledged}
          onChange={(event) => onAcknowledge(event.target.checked)}
          label="I have checked the licence and may use this data this way."
        />
        {problems.size > 0 && (
          <Alert severity="error">
            The import has not started.{" "}
            {problems.size === 1 ? "1 thing above needs a change." : `${problems.size} things above need a change.`}
          </Alert>
        )}
        {/* not `disabled` while an import runs: that would drop the keyboard focus */}
        <Button variant="contained" disabled={!acknowledged} aria-disabled={!acknowledged || running} onClick={onStart}>
          Start the import
        </Button>
        {running && (
          <Typography variant="body2">An import is running. Another can start when it has ended.</Typography>
        )}
      </Box>
    </Section>
  );
};

ConfirmStep.propTypes = {
  form: PropTypes.shape({
    columns: PropTypes.array.isRequired,
    text: PropTypes.string.isRequired,
    language: PropTypes.string.isRequired,
    rowCap: PropTypes.string.isRequired,
  }).isRequired,
  job: PropTypes.shape({
    repo_id: PropTypes.string,
    revision_sha: PropTypes.string,
    config: PropTypes.string,
    split: PropTypes.string,
  }).isRequired,
  license: PropTypes.string,
  acknowledged: PropTypes.bool.isRequired,
  onAcknowledge: PropTypes.func.isRequired,
  problems: PropTypes.instanceOf(Map).isRequired,
  running: PropTypes.bool.isRequired,
  onStart: PropTypes.func.isRequired,
};

export default ConfirmStep;
