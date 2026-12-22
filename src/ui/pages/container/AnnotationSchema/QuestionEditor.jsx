import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button, Checkbox, FormControlLabel, MenuItem, TextField, Typography } from "@mui/material";
import ConditionNote from "./ConditionNote";
import OptionTable from "./OptionTable";
import RowHeader from "./RowHeader";
import { grid, inputId, readableLabel, rowFrame, tooLong } from "./layout";

export const QUESTION_TYPES = [
  { value: "single_choice", name: "One answer" },
  { value: "multi_choice", name: "Several answers" },
  { value: "rating", name: "Rating" },
  { value: "number", name: "Number" },
  { value: "text", name: "Written text" },
  { value: "span_labels", name: "Marking words" },
];

const LAYOUTS = [
  { value: "radio", name: "A list" },
  { value: "inline", name: "In one row" },
  { value: "dropdown", name: "Dropdown" },
];

/** Above this many options a list is long to read through: a dropdown has a search box. */
const DROPDOWN_ABOVE = 12;

/** What the types without options will do. Their settings get controls in card P2-1c and are kept until then. */
function settingsText(question) {
  if (question.type === "rating") return `A whole number from ${question.min ?? 1} to ${question.max ?? 5}.`;
  if (question.type === "number") {
    const { min, max } = question;
    const limits = [min !== undefined && `at least ${min}`, max !== undefined && `at most ${max}`].filter(Boolean);
    return `A number typed by the annotator${limits.length ? `, ${limits.join(" and ")}` : ""}.`;
  }
  if (question.type === "text") return "A box to write in.";
  if (question.type === "span_labels") return "The annotator selects words in the main text and picks a label.";
  return "";
}

const QuestionEditor = ({ state, question, index, dispatch, focus, onRemove }) => {
  const headingId = `schema-${question.id}-heading`;
  const hasOptions = ["single_choice", "multi_choice", "span_labels"].includes(question.type);
  const count = question.options?.length || 0;
  const suggestDropdown =
    question.type === "single_choice" && count > DROPDOWN_ABOVE && question.layout !== "dropdown";
  const update = (changes) => dispatch({ type: "updateQuestion", id: question.id, changes });
  const changeType = (type) => {
    // a rating's scale and a number's limits share their keys but not their meaning: one must not become the other
    const numeric = ["rating", "number"];
    if (type !== question.type && numeric.includes(type) && numeric.includes(question.type)) {
      update({ min: undefined, max: undefined });
    }
    dispatch({ type: "setQuestionType", id: question.id, questionType: type });
  };
  const titleError = tooLong(question.title, 200);
  const nameError = tooLong(question.name, 40);
  const helpError = tooLong(question.description, 500);

  return (
    <Box role="group" aria-labelledby={headingId} sx={rowFrame}>
      <RowHeader
        row={question}
        index={index}
        count={state.questions.length}
        noun="Question"
        headingId={headingId}
        focus={focus}
        onMove={(by) => dispatch({ type: "moveQuestion", id: question.id, by })}
        onRemove={onRemove}
      />
      <Box sx={grid("repeat(2, minmax(0, 1fr))")}>
        <TextField
          id={inputId(question)}
          label="Question"
          required
          size="small"
          sx={{ gridColumn: "1 / -1" }}
          value={question.title}
          error={Boolean(titleError)}
          helperText={titleError || undefined}
          onChange={(e) => update({ title: e.target.value })}
        />
        <TextField
          id={`schema-${question.id}-type`}
          select
          label="Answer type"
          size="small"
          value={question.type}
          onChange={(e) => changeType(e.target.value)}
        >
          {QUESTION_TYPES.map((type) => (
            <MenuItem key={type.value} value={type.value}>
              {type.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          id={`schema-${question.id}-name`}
          label="Name"
          required
          size="small"
          value={question.name}
          error={Boolean(nameError)}
          helperText={nameError || "Used in the exported data: a-z, 0-9, _"}
          inputProps={{ autoCapitalize: "none", spellCheck: false }}
          onChange={(e) => update({ name: e.target.value })}
        />
        <TextField
          id={`schema-${question.id}-help`}
          label="Help text (optional)"
          size="small"
          multiline
          sx={{ gridColumn: "1 / -1" }}
          value={question.description || ""}
          error={Boolean(helpError)}
          helperText={helpError || undefined}
          onChange={(e) => update({ description: e.target.value })}
        />
        <FormControlLabel
          sx={readableLabel}
          label="Required"
          control={<Checkbox checked={Boolean(question.required)} onChange={(e) => update({ required: e.target.checked })} />}
        />
        {question.type === "single_choice" && (
          <TextField
            id={`schema-${question.id}-layout`}
            select
            label="Shown as"
            size="small"
            value={question.layout || "radio"}
            onChange={(e) => update({ layout: e.target.value })}
          >
            {LAYOUTS.map((layout) => (
              <MenuItem key={layout.value} value={layout.value}>
                {layout.name}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Box>
      {settingsText(question) && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          {settingsText(question)}
        </Typography>
      )}
      <ConditionNote state={state} question={question} index={index} dispatch={dispatch} focus={focus} />
      {suggestDropdown && (
        <Alert severity="info" role="status" sx={{ mt: 2 }}>
          <Box component="p" sx={{ mt: 0, mb: 1 }}>
            {`${count} options: a dropdown is easier to use than a list this long.`}
          </Box>
          <Button
            variant="outlined"
            onClick={() => {
              focus(`schema-${question.id}-layout`);
              update({ layout: "dropdown" });
            }}
          >
            Use a dropdown
          </Button>
        </Alert>
      )}
      {hasOptions && <OptionTable state={state} question={question} dispatch={dispatch} focus={focus} />}
    </Box>
  );
};

QuestionEditor.propTypes = {
  state: PropTypes.shape({ questions: PropTypes.array.isRequired }).isRequired,
  question: PropTypes.shape({
    id: PropTypes.string.isRequired,
    type: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    description: PropTypes.string,
    required: PropTypes.bool,
    layout: PropTypes.string,
    options: PropTypes.array,
    min: PropTypes.number,
    max: PropTypes.number,
  }).isRequired,
  index: PropTypes.number.isRequired,
  dispatch: PropTypes.func.isRequired,
  focus: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
};

export default QuestionEditor;
