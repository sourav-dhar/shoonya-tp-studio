import React from "react";
import PropTypes from "prop-types";
import { Box, MenuItem, Typography } from "@mui/material";
import { CheckedField } from "./Checked";
import { LockNote, useLocks } from "./locks";
import { controlId, grid, groupLabel } from "./layout";

/** What a column may hold to be read as an answer (backend annotation_schema/suggestions.py). */
const COLUMN_HOLDS = {
  single_choice: "The column holds the code of one answer.",
  multi_choice: "The column holds a list of codes, or codes joined with ;",
  rating: "The column holds a whole number of the scale.",
};
/** What can no longer be changed with annotations, beside the two lists (backend annotation_schema/evolution.py). */
const ALSO_FIXED = {
  single_choice: "the list of answers cannot be added to or cut",
  multi_choice: "the list of answers cannot be added to or cut, and fewest and most answers stay",
  rating: "the two ends of the scale stay",
};

/**
 * Where a question's suggested answer and its score are read from (card P8-2). Any field of the form may hold them,
 * a detail line too. A question that annotations already use takes no change here.
 */
const SuggestionSettings = ({ state, question, update, locked }) => {
  const { type, suggestion_field: from, suggestion_score_field: score } = question;
  // a new question of a project with annotations: publishing it is what fixes its suggestion
  const annotated = useLocks().on;
  if (locked && !question.keptSuggestion) {
    return (
      <Box sx={{ gridColumn: "1 / -1", "& > div": { mb: 0 } }}>
        <LockNote>A suggestion cannot be added to a question that annotations already use. Add a new question.</LockNote>
      </Box>
    );
  }
  const list = (key, label, value, empty, help) => (
    <CheckedField
      id={controlId(question, key)}
      select
      locked={locked}
      label={label}
      value={value || ""}
      help={help}
      SelectProps={{ displayEmpty: true }}
      InputLabelProps={{ shrink: true }}
      onChange={(e) => update({ [key]: e.target.value || undefined })}
    >
      <MenuItem value="">{empty}</MenuItem>
      {state.fields.map((field) => (
        <MenuItem key={field.id} value={field.id} sx={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>
          {field.title || field.name}
        </MenuItem>
      ))}
    </CheckedField>
  );

  return (
    <Box component="fieldset" sx={{ gridColumn: "1 / -1", minWidth: 0, border: 0, p: 0, m: 0 }}>
      <Typography component="legend" sx={groupLabel}>
        Suggested answer (optional)
      </Typography>
      <Typography variant="body2" sx={{ mb: 2 }}>
        Shown beside the question to whoever annotates, reviews or super checks. Nothing is filled in. A detail line
        that holds it is not shown while the suggestion is.
      </Typography>
      <Box sx={grid("repeat(2, minmax(0, 1fr))")}>
        {list("suggestion_field", "Suggested answer from", from, "No suggestion", from ? COLUMN_HOLDS[type] : undefined)}
        {from && list("suggestion_score_field", "How sure, from (optional)", score, "Not shown")}
      </Box>
      {locked && (
        <Box sx={{ mt: 1, "& > div": { mb: 0 } }}>
          <LockNote>
            {`Locked, because answers are compared with the suggestion that was shown: ${ALSO_FIXED[type]}. To change any of this, remove the question and add a new one.`}
          </LockNote>
        </Box>
      )}
      {!locked && from && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          {annotated
            ? `This project already has annotations: once published, these lists are locked and ${ALSO_FIXED[type]}.`
            : `Once someone has annotated, these two lists are locked and ${ALSO_FIXED[type]}.`}
        </Typography>
      )}
    </Box>
  );
};

SuggestionSettings.propTypes = {
  state: PropTypes.shape({ fields: PropTypes.array.isRequired }).isRequired,
  question: PropTypes.shape({
    id: PropTypes.string.isRequired,
    type: PropTypes.string.isRequired,
    suggestion_field: PropTypes.string,
    suggestion_score_field: PropTypes.string,
    keptSuggestion: PropTypes.bool,
  }).isRequired,
  update: PropTypes.func.isRequired,
  locked: PropTypes.bool,
};

export default SuggestionSettings;
