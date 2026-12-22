import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button } from "@mui/material";
import { conditionSources } from "./schemaModel";

/**
 * The condition of a question, in words. Editing it is card P2-1c; here it can be read and removed. A condition that
 * no longer works (its question moved below, changed its type, lost the answers it names) stays in the form, so it is
 * said so instead of silently dropped.
 */
const ConditionNote = ({ state, question, index, dispatch, focus }) => {
  const condition = question.visible_when;
  if (!condition) return null;
  const source = state.questions.find((q) => q.id === condition.question);
  const options = source.options || source.labels || [];
  const answers = condition.any_of
    .map((id) => options.find((o) => o.id === id))
    .filter(Boolean)
    .map((o) => `“${o.label || o.code}”`);
  const works = answers.length > 0 && conditionSources(state, question.id).some((q) => q.id === source.id);
  const text = `Shown only when “${source.title || source.name}” is ${answers.join(" or ") || "(no answer left)"}.`;
  const remove = (
    <Button
      variant="outlined"
      aria-label="Remove condition"
      aria-describedby={`schema-${question.id}-condition`}
      onClick={() => {
        focus(`schema-${question.id}-main`);
        dispatch({ type: "setCondition", questionId: question.id, condition: null });
      }}
    >
      Remove condition
    </Button>
  );
  return (
    <Box sx={{ mt: 2 }}>
      {works ? (
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
          <Box component="p" id={`schema-${question.id}-condition`} sx={{ m: 0, typography: "body2" }}>
            {text}
          </Box>
          {remove}
        </Box>
      ) : (
        <Alert severity="warning" role="status">
          <Box component="p" id={`schema-${question.id}-condition`} sx={{ mt: 0, mb: 1 }}>
            {`This condition no longer works: question ${index + 1} can only depend on an earlier choice question that is always shown, and on answers that question still has. ${text}`}
          </Box>
          {remove}
        </Alert>
      )}
    </Box>
  );
};

ConditionNote.propTypes = {
  state: PropTypes.shape({ questions: PropTypes.array.isRequired }).isRequired,
  question: PropTypes.shape({
    id: PropTypes.string.isRequired,
    visible_when: PropTypes.shape({ question: PropTypes.string, any_of: PropTypes.array }),
  }).isRequired,
  index: PropTypes.number.isRequired,
  dispatch: PropTypes.func.isRequired,
  focus: PropTypes.func.isRequired,
};

export default ConditionNote;
