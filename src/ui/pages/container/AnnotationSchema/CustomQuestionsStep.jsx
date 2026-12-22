import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, MenuItem, TextField, Typography } from "@mui/material";
import { MenuProps } from "../../../../utils/utils";
import AskDialog from "./AskDialog";
import SchemaBuilder from "./SchemaBuilder";

/** The step of the create-project page for custom questions (card P2-2b): the builder and its live preview. */
const CustomQuestionsStep = ({ datasetId, refusal, onCheck, ask, languages, language, onLanguage }) => (
  <Box data-testid="custom-questions" sx={{ mt: 3, textAlign: "left" }}>
    <Typography component="h2" variant="h4" sx={{ fontWeight: 700, mb: 1 }}>
      Custom questions
    </Typography>
    <Typography variant="body2" sx={{ maxWidth: "70ch" }}>
      Make the form annotators fill in. The columns and the preview come from the first dataset chosen above. Nothing is
      saved until you create the project.
    </Typography>
    <TextField
      id="custom-target-language"
      select
      label="Target language (optional)"
      value={language}
      onChange={(e) => onLanguage(e.target.value)}
      SelectProps={{ MenuProps }}
      helperText="The language annotators type in. For Bengali, Hindi and others written in their scripts, phonetic typing starts switched on."
      sx={{ mt: 2, width: { xs: "100%", sm: 420 } }}
    >
      <MenuItem value="">None</MenuItem>
      {languages.map((item) => (
        <MenuItem key={item.value} value={item.value}>
          {item.name}
        </MenuItem>
      ))}
    </TextField>
    <SchemaBuilder embedded datasetId={datasetId} refusal={refusal} onCheck={onCheck} />
    <AskDialog
      {...ask}
      title="Discard your questions?"
      text="The form you built is not saved anywhere, and this change takes it off the page."
      yes="Discard it"
      no="Keep my form"
    />
  </Box>
);

CustomQuestionsStep.propTypes = {
  datasetId: PropTypes.string,
  refusal: PropTypes.object,
  onCheck: PropTypes.func.isRequired,
  ask: PropTypes.shape({ open: PropTypes.bool, onYes: PropTypes.func, onNo: PropTypes.func }).isRequired,
  languages: PropTypes.arrayOf(PropTypes.shape({ name: PropTypes.string, value: PropTypes.string })).isRequired,
  language: PropTypes.string.isRequired,
  onLanguage: PropTypes.func.isRequired,
};

/** Beside the Create button: what it waits for, and why the server did not create the project. */
export const CustomCreateNotes = ({ busy, refusal }) => (
  <Box sx={{ mb: 1.5, textAlign: "left", overflowWrap: "anywhere" }}>
    {refusal && (
      <Alert severity="error" data-testid="custom-create-refusal" sx={{ mb: 1, "& .MuiAlert-message": { minWidth: 0 } }}>
        {refusal.message}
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
