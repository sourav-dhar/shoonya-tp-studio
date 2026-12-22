import React, { Suspense, useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button, FormControlLabel, Switch, TextField, Typography } from "@mui/material";
import { placeOf } from "./ProblemSummary";
import { readableLabel, sectionTitle } from "./layout";
import useSchemaPreview, { previewBody } from "./useSchemaPreview";

const LsPreview = React.lazy(() => import("./LsPreview"));

// Beside a form on a wide screen; on a phone it is behind the switch, so that the form stays short.
const startsShown = () => Boolean(window.matchMedia?.("(min-width: 900px)").matches);

/** What stands in the way of the preview. Not an alert: it changes while the owner types. */
const Problems = ({ answer }) => (
  <Alert severity="warning" role="presentation" sx={{ "& .MuiAlert-message": { minWidth: 0 } }}>
    <Box component="ul" sx={{ m: 0, pl: 2.5, overflowWrap: "anywhere" }}>
      {answer.problems.map((problem, index) => (
        // eslint-disable-next-line react/no-array-index-key
        <li key={index}>{`${placeOf(problem.path, answer.schema)}: ${problem.message}`}</li>
      ))}
    </Box>
    {answer.more > 0 && <Box sx={{ mt: 1 }}>{`And ${answer.more} more.`}</Box>}
  </Alert>
);

Problems.propTypes = {
  answer: PropTypes.shape({ problems: PropTypes.array, more: PropTypes.number, schema: PropTypes.object }).isRequired,
};

const statusText = (ready, answer, current) => {
  if (!ready) return "Add a field and a question to see the preview.";
  if (!answer) return "Preparing the preview.";
  if (!current) return "Updating the preview.";
  if (answer.kind === "invalid") return "The preview needs a form without problems.";
  if (answer.kind === "throttled") return "The preview was asked for too often. It is asked for again shortly.";
  return "";
};

/**
 * The live preview (card P2-2a): the annotator's screen as the server generates it from the draft, never from XML made
 * in the browser. `alwaysCheck` asks the server also while the preview is hidden; `onCheck({schema, valid})` says
 * whether the server takes the draft as it is now.
 */
const SchemaPreview = ({ schema, datasetId, alwaysCheck, onCheck }) => {
  const [show, setShow] = useState(startsShown);
  const [sample, setSample] = useState("");
  const ready = schema.fields.length > 0 && schema.questions.length > 0;
  const asks = ready && (show || alwaysCheck);
  const { answer, current, retry } = useSchemaPreview(asks ? previewBody(schema, datasetId, sample) : null);

  const valid = current && answer.kind === "ready";
  const schemaJson = JSON.stringify(schema);
  useEffect(() => {
    onCheck?.({ schema: JSON.parse(schemaJson), valid });
  }, [schemaJson, valid]); // eslint-disable-line react-hooks/exhaustive-deps

  const status = show || alwaysCheck ? statusText(ready, answer, current) : "";

  return (
    <Box component="section" aria-labelledby="schema-preview" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 4 }}>
      <Typography id="schema-preview" component="h2" variant="h5" sx={sectionTitle}>
        Preview (example, not saved)
      </Typography>
      <FormControlLabel
        control={<Switch checked={show} onChange={(e) => setShow(e.target.checked)} />}
        label="Show preview"
        sx={readableLabel}
      />
      {show && (
        <TextField
          id="schema-preview-sample"
          label="Sample text (optional)"
          multiline
          minRows={2}
          fullWidth
          value={sample}
          onChange={(e) => setSample(e.target.value)}
          helperText="Shown in place of the main text, to see how a text of your own looks."
          sx={{ mt: 1, mb: 1 }}
        />
      )}
      {/* always there, so that what appears in it is announced */}
      <Box role="status">
        {status && (
          <Typography variant="body2" sx={{ my: 1 }}>
            {status}
          </Typography>
        )}
      </Box>
      {answer?.kind === "invalid" && <Problems answer={answer} />}
      {answer?.kind === "failed" && (
        <Alert
          severity="warning"
          role="status"
          action={
            <Button color="inherit" onClick={retry}>
              Try again
            </Button>
          }
        >
          {answer.message}
        </Alert>
      )}
      {show && answer?.kind === "ready" && (
        <Suspense fallback={<Typography variant="body2">Loading the annotation screen.</Typography>}>
          <LsPreview config={answer.config} data={answer.data} />
        </Suspense>
      )}
    </Box>
  );
};

SchemaPreview.propTypes = {
  schema: PropTypes.shape({ fields: PropTypes.array.isRequired, questions: PropTypes.array.isRequired }).isRequired,
  datasetId: PropTypes.string,
  alwaysCheck: PropTypes.bool,
  onCheck: PropTypes.func,
};

export default SchemaPreview;
