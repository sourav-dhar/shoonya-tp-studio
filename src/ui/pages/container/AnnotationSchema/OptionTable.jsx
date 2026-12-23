import React from "react";
import PropTypes from "prop-types";
import { Box, MenuItem } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import { AddButton, CheckedField, Problem, helperId, useProblems } from "./Checked";
import ColourSwatch, { COLOURS } from "./ColourSwatch";
import RowHeader from "./RowHeader";
import { LockNote, useLocks } from "./locks";
import { controlId, grid, inputId, tooLong } from "./layout";
import { freeHotkeys, suggestCode, takesOldCode } from "./schemaModel";

const wideOnPhone = { gridColumn: { xs: "1 / -1", sm: "auto" } };

/** What to say under an empty code of a labelled option. */
function codeHint(option) {
  if (option.code || !option.label) return "";
  return suggestCode(option.label) ? "A code is needed." : "Type a code yourself: this label cannot give one.";
}

/** The options of a choice question, or the labels of a span question. */
const OptionTable = ({ state, question, dispatch, focus }) => {
  const spans = question.type === "span_labels";
  const noun = spans ? "Label" : "Option";
  const rows = (spans ? question.labels : question.options) || [];
  const free = freeHotkeys(state);
  const addId = controlId(question, "add-option");
  const problemAt = useProblems();
  const locks = useLocks();
  // on a question whose answers are compared with a suggestion, none is added or removed (evolution.py)
  const fixed = locks.row(question.id) && question.keptSuggestion;

  const update = (option, changes) =>
    dispatch({ type: "updateOption", questionId: question.id, id: option.id, changes });

  return (
    <Box sx={{ mt: 2 }}>
      {rows.map((option, index) => {
        const headingId = controlId(option, "heading");
        const rowSlot = controlId(option, "row");
        const oldCode =
          !locks.row(option.id) && takesOldCode(question, option.code, option.label)
            ? "An option that was here had this code, and answers are stored under it. Choose another."
            : "";
        const hint = codeHint(option) || oldCode;
        const codeError = hint || tooLong(option.code, 40);
        const labelError = tooLong(option.label, 100);
        const keys = option.hotkey && !free.includes(option.hotkey) ? [option.hotkey, ...free] : free;
        return (
          <Box
            key={option.id}
            role="group"
            aria-labelledby={headingId}
            aria-describedby={problemAt(rowSlot) ? helperId(rowSlot) : undefined}
            sx={{ borderTop: 1, borderColor: "divider", pt: 1, pb: 2 }}
          >
            <RowHeader
              row={option}
              index={index}
              count={rows.length}
              noun={noun}
              headingId={headingId}
              level="h4"
              focus={focus}
              removeDisabled={fixed}
              onMove={(by) => dispatch({ type: "moveOption", questionId: question.id, id: option.id, by })}
              onRemove={() => {
                focus(addId);
                dispatch({ type: "removeOption", questionId: question.id, id: option.id });
              }}
            />
            <Problem id={rowSlot} />
            {/* Key and Colour are short: they share a row on a phone too, the text boxes get the whole width. */}
            <Box
              sx={{
                ...grid("repeat(2, minmax(0, 1fr))", "repeat(4, minmax(0, 1fr))"),
                gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
              }}
            >
              <CheckedField
                id={inputId(option)}
                label="Label"
                required
                sx={wideOnPhone}
                value={option.label}
                hint={labelError}
                onChange={(e) => update(option, { label: e.target.value })}
              />
              <CheckedField
                id={controlId(option, "code")}
                locked={locks.row(option.id)}
                label="Code (a-z, 0-9, _)"
                required
                sx={wideOnPhone}
                value={option.code}
                hint={codeError}
                inputProps={{ autoCapitalize: "none", spellCheck: false }}
                onChange={(e) => update(option, { code: e.target.value })}
              />
              <CheckedField
                id={controlId(option, "key")}
                select
                label="Key"
                value={option.hotkey || ""}
                onChange={(e) => update(option, { hotkey: e.target.value })}
                SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
              >
                <MenuItem value="">None</MenuItem>
                {keys.map((key) => (
                  <MenuItem key={key} value={key}>
                    {key}
                  </MenuItem>
                ))}
              </CheckedField>
              <CheckedField
                id={controlId(option, "colour")}
                select
                label="Colour"
                value={option.colour || ""}
                onChange={(e) => update(option, { colour: e.target.value })}
              >
                <MenuItem value="">Not set</MenuItem>
                {COLOURS.map((colour) => (
                  <MenuItem key={colour.value} value={colour.value}>
                    <ColourSwatch colour={colour} />
                  </MenuItem>
                ))}
              </CheckedField>
              <CheckedField
                id={controlId(option, "help")}
                label="Help (optional)"
                sx={{ gridColumn: "1 / -1" }}
                value={option.description || ""}
                hint={tooLong(option.description, 300)}
                onChange={(e) => update(option, { description: e.target.value })}
              />
            </Box>
          </Box>
        );
      })}
      {fixed && <LockNote>Answers cannot be added or removed: they are compared with the suggestion.</LockNote>}
      <AddButton
        id={addId}
        disabled={fixed}
        startIcon={<AddIcon />}
        onClick={() => {
          focus(inputId({ id: `r${state.nextId}` }));
          dispatch({ type: "addOption", questionId: question.id });
        }}
      >
        {`Add ${noun.toLowerCase()}`}
      </AddButton>
    </Box>
  );
};

OptionTable.propTypes = {
  state: PropTypes.shape({ nextId: PropTypes.number.isRequired, questions: PropTypes.array.isRequired }).isRequired,
  question: PropTypes.shape({
    id: PropTypes.string.isRequired,
    type: PropTypes.string.isRequired,
    options: PropTypes.array,
    labels: PropTypes.array,
  }).isRequired,
  dispatch: PropTypes.func.isRequired,
  focus: PropTypes.func.isRequired,
};

export default OptionTable;
