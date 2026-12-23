import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button, MenuItem, Typography } from "@mui/material";
import { CheckedBox, CheckedField, Problem, helperId, useProblems } from "./Checked";
import ConditionPicker from "./ConditionPicker";
import OptionTable from "./OptionTable";
import QuestionSettings from "./QuestionSettings";
import RowHeader from "./RowHeader";
import { LockNote, useLocks } from "./locks";
import { controlId, grid, inputId, rowFrame, tooLong } from "./layout";

export const QUESTION_TYPES = [
  { value: "single_choice", name: "One answer" },
  { value: "multi_choice", name: "Several answers" },
  { value: "rating", name: "Rating" },
  { value: "number", name: "Number" },
  { value: "text", name: "Written text" },
  { value: "span_labels", name: "Marking words" },
];

/** Above this many options a list is long to read through: a dropdown has a search box. */
const DROPDOWN_ABOVE = 12;

const QuestionEditor = ({ state, question, index, dispatch, focus, onRemove }) => {
  const headingId = `schema-${question.id}-heading`;
  const hasOptions = ["single_choice", "multi_choice", "span_labels"].includes(question.type);
  const count = question.options?.length || 0;
  const suggestDropdown =
    question.type === "single_choice" && count > DROPDOWN_ABOVE && question.layout !== "dropdown";
  const update = (changes) => dispatch({ type: "updateQuestion", id: question.id, changes });
  const locked = useLocks().row(question.id);
  const rowSlot = controlId(question, "row");
  const rowProblem = useProblems()(rowSlot);
  const titleError = tooLong(question.title, 200);
  // a new question under an old name would be given that question's answers
  const oldName = !locked && state.reservedNames?.includes(question.name);
  const nameError = oldName
    ? "Another question had this name, and answers are stored under it. Choose another name."
    : tooLong(question.name, 40);
  const helpError = tooLong(question.description, 500);

  return (
    <Box
      role="group"
      aria-labelledby={headingId}
      aria-describedby={rowProblem ? helperId(rowSlot) : undefined}
      sx={rowFrame}
    >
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
      <Problem id={rowSlot} />
      {locked && (
        <LockNote>
          {`Name and answer type are locked: annotations already use them.${hasOptions ? " So are the codes of its answers." : ""} To change one, add a new question.`}
        </LockNote>
      )}
      <Box sx={grid("repeat(2, minmax(0, 1fr))")}>
        <CheckedField
          id={inputId(question)}
          label="Question"
          required
          sx={{ gridColumn: "1 / -1" }}
          value={question.title}
          hint={titleError}
          onChange={(e) => update({ title: e.target.value })}
        />
        <CheckedField
          id={controlId(question, "type")}
          locked={locked}
          select
          label="Answer type"
          value={question.type}
          onChange={(e) => dispatch({ type: "setQuestionType", id: question.id, questionType: e.target.value })}
        >
          {QUESTION_TYPES.map((type) => (
            <MenuItem key={type.value} value={type.value}>
              {type.name}
            </MenuItem>
          ))}
        </CheckedField>
        <CheckedField
          id={controlId(question, "name")}
          locked={locked}
          label="Name"
          required
          value={question.name}
          hint={nameError}
          help="Used in the exported data: a-z, 0-9, _"
          inputProps={{ autoCapitalize: "none", spellCheck: false }}
          onChange={(e) => update({ name: e.target.value })}
        />
        <CheckedField
          id={controlId(question, "help")}
          label="Help text (optional)"
          multiline
          sx={{ gridColumn: "1 / -1" }}
          value={question.description || ""}
          hint={helpError}
          onChange={(e) => update({ description: e.target.value })}
        />
        <CheckedBox
          id={controlId(question, "required")}
          label="Required"
          checked={Boolean(question.required)}
          onChange={(e) => update({ required: e.target.checked })}
        />
        <CheckedBox
          id={controlId(question, "publishable")}
          label="Answers may be published with the dataset"
          // as the server decides when the owner does not: written text only when it starts from a field of the record
          checked={question.publishable ?? (question.type !== "text" || Boolean(question.prefill_field))}
          onChange={(e) => update({ publishable: e.target.checked })}
        />
      </Box>
      <QuestionSettings state={state} question={question} update={update} locked={locked} />
      {question.type === "span_labels" && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          The annotator selects words in that text and picks a label.
        </Typography>
      )}
      <ConditionPicker state={state} question={question} index={index} dispatch={dispatch} focus={focus} />
      {suggestDropdown && (
        <Alert severity="info" role="status" sx={{ mt: 2 }}>
          <Box component="p" sx={{ mt: 0, mb: 1 }}>
            {`${count} options: a dropdown is easier to use than a list this long.`}
          </Box>
          <Button
            variant="outlined"
            onClick={() => {
              focus(controlId(question, "layout"));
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
  state: PropTypes.shape({ questions: PropTypes.array.isRequired, fields: PropTypes.array.isRequired }).isRequired,
  question: PropTypes.shape({
    id: PropTypes.string.isRequired,
    type: PropTypes.string.isRequired,
    title: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    description: PropTypes.string,
    required: PropTypes.bool,
    layout: PropTypes.string,
    options: PropTypes.array,
    publishable: PropTypes.bool,
    prefill_field: PropTypes.string,
  }).isRequired,
  index: PropTypes.number.isRequired,
  dispatch: PropTypes.func.isRequired,
  focus: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
};

export default QuestionEditor;
