import React from "react";
import PropTypes from "prop-types";
import { Box, Button, MenuItem, TextField } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ColourSwatch, { COLOURS } from "./ColourSwatch";
import RowHeader from "./RowHeader";
import { grid, inputId, tooLong } from "./layout";
import { freeHotkeys, suggestCode } from "./schemaModel";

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
  const addId = `schema-${question.id}-add-option`;

  const update = (option, changes) =>
    dispatch({ type: "updateOption", questionId: question.id, id: option.id, changes });

  return (
    <Box sx={{ mt: 2 }}>
      {rows.map((option, index) => {
        const headingId = `schema-${option.id}-heading`;
        const hint = codeHint(option);
        const codeError = hint || tooLong(option.code, 40);
        const labelError = tooLong(option.label, 100);
        const keys = option.hotkey && !free.includes(option.hotkey) ? [option.hotkey, ...free] : free;
        return (
          <Box
            key={option.id}
            role="group"
            aria-labelledby={headingId}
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
              onMove={(by) => dispatch({ type: "moveOption", questionId: question.id, id: option.id, by })}
              onRemove={() => {
                focus(addId);
                dispatch({ type: "removeOption", questionId: question.id, id: option.id });
              }}
            />
            {/* Key and Colour are short: they share a row on a phone too, the text boxes get the whole width. */}
            <Box
              sx={{
                ...grid("repeat(2, minmax(0, 1fr))", "repeat(4, minmax(0, 1fr))"),
                gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
              }}
            >
              <TextField
                id={inputId(option)}
                label="Label"
                required
                size="small"
                sx={wideOnPhone}
                value={option.label}
                error={Boolean(labelError)}
                helperText={labelError || undefined}
                onChange={(e) => update(option, { label: e.target.value })}
              />
              <TextField
                id={`schema-${option.id}-code`}
                label="Code (a-z, 0-9, _)"
                required
                size="small"
                sx={wideOnPhone}
                value={option.code}
                error={Boolean(codeError)}
                helperText={codeError || undefined}
                inputProps={{ autoCapitalize: "none", spellCheck: false }}
                onChange={(e) => update(option, { code: e.target.value })}
              />
              <TextField
                id={`schema-${option.id}-key`}
                select
                label="Key"
                size="small"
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
              </TextField>
              <TextField
                id={`schema-${option.id}-colour`}
                select
                label="Colour"
                size="small"
                value={option.colour || ""}
                onChange={(e) => update(option, { colour: e.target.value })}
              >
                <MenuItem value="">Not set</MenuItem>
                {COLOURS.map((colour) => (
                  <MenuItem key={colour.value} value={colour.value}>
                    <ColourSwatch colour={colour} />
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                id={`schema-${option.id}-help`}
                label="Help (optional)"
                size="small"
                sx={{ gridColumn: "1 / -1" }}
                value={option.description || ""}
                error={Boolean(tooLong(option.description, 300))}
                helperText={tooLong(option.description, 300) || undefined}
                onChange={(e) => update(option, { description: e.target.value })}
              />
            </Box>
          </Box>
        );
      })}
      <Button
        id={addId}
        variant="outlined"
        startIcon={<AddIcon />}
        onClick={() => {
          focus(inputId({ id: `r${state.nextId}` }));
          dispatch({ type: "addOption", questionId: question.id });
        }}
      >
        {`Add ${noun.toLowerCase()}`}
      </Button>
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
