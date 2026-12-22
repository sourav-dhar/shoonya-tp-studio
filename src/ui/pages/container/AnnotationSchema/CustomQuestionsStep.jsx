import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, Typography } from "@mui/material";
import SchemaBuilder from "./SchemaBuilder";

/** The step of the create-project page for custom questions (card P2-2b): the builder and its live preview. */
const CustomQuestionsStep = ({ datasetId, refusal, onCheck }) => (
  <Box data-testid="custom-questions" sx={{ mt: 3, textAlign: "left" }}>
    <Typography component="h2" variant="h4" sx={{ fontWeight: 700, mb: 1 }}>
      Custom questions
    </Typography>
    <Typography variant="body2" sx={{ maxWidth: "70ch" }}>
      Make the form annotators fill in. The columns and the preview come from the first dataset chosen above. Nothing is
      saved until you create the project.
    </Typography>
    <SchemaBuilder embedded datasetId={datasetId} refusal={refusal} onCheck={onCheck} />
  </Box>
);

CustomQuestionsStep.propTypes = {
  datasetId: PropTypes.string,
  refusal: PropTypes.object,
  onCheck: PropTypes.func.isRequired,
};

/** Beside the Create button: what it waits for, and why the server did not create the project. */
export const CustomCreateNotes = ({ busy, refusal }) => (
  <Box sx={{ mb: 1.5, textAlign: "left", overflowWrap: "anywhere" }}>
    {refusal && (
      <Alert severity="error" data-testid="custom-create-refusal" sx={{ mb: 1, "& .MuiAlert-message": { minWidth: 0 } }}>
        {`The project was not created.${refusal.message ? ` ${refusal.message}` : ""}`}
        {refusal.problems.length > 0 && " The problems are listed under “Check the form” and beside their controls."}
      </Alert>
    )}
    <Typography variant="body2" role="status">
      {busy
        ? "Creating the project."
        : "Create Project turns on when there is a title, a description, a dataset, a sampling type and a form the server takes."}
    </Typography>
  </Box>
);

CustomCreateNotes.propTypes = {
  busy: PropTypes.bool.isRequired,
  refusal: PropTypes.shape({ message: PropTypes.string, problems: PropTypes.array.isRequired }),
};

export default CustomQuestionsStep;
