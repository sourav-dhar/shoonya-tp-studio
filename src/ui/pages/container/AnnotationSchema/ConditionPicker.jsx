import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button, FormControl, FormControlLabel, FormGroup, FormHelperText, FormLabel, Checkbox, MenuItem } from "@mui/material";
import { CheckedField, helperId, useProblems } from "./Checked";
import { controlId, groupLabel, readableLabel } from "./layout";
import { conditionSources } from "./schemaModel";
import { useLocks } from "./locks";

/** The server's limit on the answers of one condition (backend spec.py, MAX_ANY_OF). */
const MAX_ANSWERS = 10;

const optionsOf = (question) => question.options || question.labels || [];

/**
 * "Show only when ...": an earlier choice question that is always shown, and some of its answers. A condition that no
 * longer works (its question moved below, changed its type, lost the answers it named) stays in the form, so it is
 * said so instead of silently dropped.
 */
const ConditionPicker = ({ state, question, index, dispatch, focus }) => {
  const problemAt = useProblems();
  // once there are annotations a condition can only get wider: none is given, and it keeps its question
  const locked = useLocks().row(question.id);
  const condition = question.visible_when;
  const sources = conditionSources(state, question.id);
  const sourceId = controlId(question, "condition-question");
  const answersId = controlId(question, "condition-any_of");
  const addId = controlId(question, "add-condition");
  const set = (next) => dispatch({ type: "setCondition", questionId: question.id, condition: next });

  if (!condition) {
    if (locked) {
      // the one it was loaded with, if its question still allows it
      const kept = question.keptCondition;
      if (!kept || !sources.some((q) => q.id === kept.question)) return null;
      return (
        <Box sx={{ mt: 2 }}>
          <Button
            id={addId}
            variant="text"
            onClick={() => {
              focus(sourceId);
              set(kept);
            }}
          >
            Add the condition again
          </Button>
        </Box>
      );
    }
    if (!sources.length) return null;
    const dependents = state.questions.flatMap((q, i) => (q.visible_when?.question === question.id ? [i + 1] : []));
    if (dependents.length) {
      // a condition here would break them: only a question that is always shown can be depended on
      const who = `question${dependents.length > 1 ? "s" : ""} ${dependents.join(", ")}`;
      return (
        <Box component="p" sx={{ mt: 2, mb: 0, typography: "body2" }}>
          {`Always shown: ${who} ${dependents.length > 1 ? "depend" : "depends"} on its answer.`}
        </Box>
      );
    }
    return (
      <Box sx={{ mt: 2 }}>
        <Button
          id={addId}
          variant="text"
          onClick={() => {
            focus(sourceId);
            set({ question: sources[sources.length - 1].id, any_of: [] });
          }}
        >
          Add a condition
        </Button>
      </Box>
    );
  }

  const source = state.questions.find((q) => q.id === condition.question);
  const allowed = sources.some((q) => q.id === source.id);
  const listed = allowed ? sources : [...sources, source];
  const options = optionsOf(source);
  const chosen = new Set(condition.any_of);
  const answers = options.filter((o) => chosen.has(o.id));
  const full = answers.length >= MAX_ANSWERS;
  // a problem of the answers leads to the first one that can be pressed
  const firstOpen = options.find((o) => chosen.has(o.id) || !full);
  const problem = problemAt(answersId);
  let hint = "";
  if (!answers.length) hint = "Choose at least one answer.";
  else if (answers.length > MAX_ANSWERS) hint = `Too many answers: ${answers.length} of ${MAX_ANSWERS}.`;
  const note = problem || hint || (answers.length === MAX_ANSWERS ? `At most ${MAX_ANSWERS} answers.` : "");

  const toggle = (option, on) =>
    set({
      question: source.id,
      any_of: options.filter((o) => (o.id === option.id ? on : chosen.has(o.id))).map((o) => o.id),
    });

  const nameOf = (q) => {
    const at = state.questions.indexOf(q) + 1;
    const title = q.title || q.name;
    return `Question ${at}: ${title}${q === source && !allowed ? " (not allowed here)" : ""}`;
  };
  const answerName = (option, i) => option.label || option.code || `Option ${i + 1} (no label yet)`;
  const words = answers.map((o) => `“${o.label || o.code}”`).join(" or ");

  return (
    <FormControl component="fieldset" sx={{ display: "block", mt: 3, minWidth: 0, width: "100%" }}>
      <FormLabel component="legend" sx={groupLabel}>
        Show only when
      </FormLabel>
      {!allowed && (
        <Alert severity="warning" role="status" sx={{ mb: 2 }}>
          {`This condition no longer works: question ${index + 1} can only depend on an earlier choice question that is always shown. Choose another question, move the rows back or remove the condition.`}
        </Alert>
      )}
      <CheckedField
        id={sourceId}
        locked={locked}
        select
        label="Earlier question"
        fullWidth
        // a long question title wraps in the box: on a phone an ellipsis would hide which question it is
        sx={{ mt: 1, "& .MuiSelect-select.MuiSelect-select": { whiteSpace: "normal", overflowWrap: "anywhere" } }}
        value={source.id}
        SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 320, maxWidth: "calc(100vw - 32px)" } } } }}
        onChange={(e) => {
          if (e.target.value !== source.id) set({ question: e.target.value, any_of: [] });
        }}
      >
        {listed.map((q) => (
          <MenuItem key={q.id} value={q.id} sx={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>
            {nameOf(q)}
          </MenuItem>
        ))}
      </CheckedField>
      <FormControl
        component="fieldset"
        error={Boolean(problem || hint)}
        aria-describedby={note ? helperId(answersId) : undefined}
        sx={{ display: "block", mt: 2, minWidth: 0 }}
      >
        <FormLabel component="legend" sx={groupLabel}>
          The answer is one of
        </FormLabel>
        <FormGroup row sx={{ columnGap: 1, overflowWrap: "anywhere" }}>
          {options.map((option, i) => (
            <FormControlLabel
              key={option.id}
              sx={{ ...readableLabel, maxWidth: "100%" }}
              label={answerName(option, i)}
              control={
                <Checkbox
                  id={option === firstOpen ? answersId : `${answersId}-${i}`}
                  checked={chosen.has(option.id)}
                  disabled={!chosen.has(option.id) && full}
                  inputProps={{ "aria-describedby": note ? helperId(answersId) : undefined }}
                  onChange={(e) => toggle(option, e.target.checked)}
                />
              }
            />
          ))}
        </FormGroup>
        {note && (
          <FormHelperText id={helperId(answersId)} sx={{ mx: 0 }}>
            {note}
          </FormHelperText>
        )}
      </FormControl>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mt: 1 }}>
        {answers.length > 0 && (
          <Box component="p" sx={{ m: 0, typography: "body2", minWidth: 0, overflowWrap: "anywhere" }}>
            {`Shown only when “${source.title || source.name}” is ${words}.`}
          </Box>
        )}
        <Button
          variant="outlined"
          onClick={() => {
            focus(addId, controlId(question, "main"));
            set(null);
          }}
        >
          Remove condition
        </Button>
      </Box>
    </FormControl>
  );
};

ConditionPicker.propTypes = {
  state: PropTypes.shape({ questions: PropTypes.array.isRequired }).isRequired,
  question: PropTypes.shape({
    id: PropTypes.string.isRequired,
    visible_when: PropTypes.shape({ question: PropTypes.string, any_of: PropTypes.array }),
  }).isRequired,
  index: PropTypes.number.isRequired,
  dispatch: PropTypes.func.isRequired,
  focus: PropTypes.func.isRequired,
};

export default ConditionPicker;
