import React from "react";
import PropTypes from "prop-types";
import { Box, MenuItem, TextField, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import { AddButton, CheckedBox, CheckedField, NumberField, Problem, helperId, useProblems } from "./Checked";
import RowHeader from "./RowHeader";
import { LockNote, useLocks } from "./locks";
import { ADD_FIELD, controlId, grid, inputId, rowFrame, tooLong } from "./layout";

const FIELD_TYPES = [
  { value: "text", name: "Short text" },
  { value: "long_text", name: "Long text" },
  { value: "metadata", name: "Detail line" },
];

/** How an annotator's selection snaps (spec B.2, `span_granularity`). */
const MARKING = [
  { value: "symbol", name: "Single characters" },
  { value: "word", name: "Whole words" },
];

const KINDS = { str: "text", num: "number", bool: "true or false", json: "structured" };

/** A column in the list: its name, what it holds and one value of it, wrapped rather than cut. */
const ColumnChoice = ({ column, used }) => (
  <Box sx={{ whiteSpace: "normal", overflowWrap: "anywhere", minWidth: 0 }}>
    <Box component="span" sx={{ fontWeight: 700 }}>
      {column.key}
    </Box>
    {` (${(column.kinds || []).map((kind) => KINDS[kind] || kind).join(", ") || "empty"})`}
    {used ? ", already added" : ""}
    {column.samples?.[0] && (
      <Box component="span" sx={{ display: "block", typography: "caption" }}>
        {`For example: ${column.samples[0].slice(0, 80)}`}
      </Box>
    )}
  </Box>
);

ColumnChoice.propTypes = {
  column: PropTypes.shape({ key: PropTypes.string, kinds: PropTypes.array, samples: PropTypes.array }).isRequired,
  used: PropTypes.bool.isRequired,
};

/** What annotators see: one row per piece of the record that the form shows. */
const FieldListEditor = ({ state, columns, dispatch, focus, onRemove }) => {
  const { fields } = state;
  const shown = fields.filter((f) => f.type !== "metadata");
  // the server takes the first text field when none is marked
  const primary = shown.find((f) => f.primary) || shown[0];
  const used = new Set(fields.map((f) => f.source || f.name));
  const newRow = () => focus(inputId({ id: `r${state.nextId}` }));
  const update = (field, changes) => dispatch({ type: "updateField", id: field.id, changes });
  const problemAt = useProblems();
  const locks = useLocks();

  return (
    <Box>
      {fields.map((field, index) => {
        const headingId = controlId(field, "heading");
        const rowSlot = controlId(field, "row");
        const keys = columns.map((c) => c.key);
        if (field.source && !keys.includes(field.source)) keys.push(field.source);
        const titleError = tooLong(field.title, 120);
        const nameError = tooLong(field.name, 40);
        const locked = locks.row(field.id);
        return (
          <Box
            key={field.id}
            role="group"
            aria-labelledby={headingId}
            aria-describedby={problemAt(rowSlot) ? helperId(rowSlot) : undefined}
            sx={{ ...rowFrame, mb: 2 }}
          >
            <RowHeader
              row={field}
              index={index}
              count={fields.length}
              noun="Field"
              headingId={headingId}
              focus={focus}
              onMove={(by) => dispatch({ type: "moveField", id: field.id, by })}
              onRemove={() => onRemove(field, index)}
              removeDisabled={locks.on}
            />
            <Problem id={rowSlot} />
            {locked && (
              <LockNote>Name, column and type are locked: the tasks hold this field&apos;s text. It cannot be removed.</LockNote>
            )}
            <Box sx={grid("repeat(2, minmax(0, 1fr))")}>
              <CheckedField
                id={inputId(field)}
                label="Title"
                required
                value={field.title}
                hint={titleError}
                onChange={(e) => update(field, { title: e.target.value })}
              />
              <CheckedField
                id={controlId(field, "name")}
                locked={locked}
                label="Name"
                required
                value={field.name}
                hint={nameError}
                help="a-z, 0-9, _"
                inputProps={{ autoCapitalize: "none", spellCheck: false }}
                onChange={(e) => update(field, { name: e.target.value })}
              />
              <CheckedField
                id={controlId(field, "source")}
                locked={locked}
                select={columns.length > 0}
                label="Dataset column"
                value={field.source || ""}
                help={field.source ? "" : "Empty: the field's name is used."}
                inputProps={columns.length ? undefined : { autoCapitalize: "none", spellCheck: false }}
                onChange={(e) => update(field, { source: e.target.value || undefined })}
              >
                {columns.length > 0 &&
                  keys.map((key) => (
                    <MenuItem key={key} value={key}>
                      {key}
                    </MenuItem>
                  ))}
              </CheckedField>
              <CheckedField
                id={controlId(field, "type")}
                locked={locked}
                select
                label="Shown as"
                value={field.type}
                onChange={(e) => update(field, { type: e.target.value })}
              >
                {FIELD_TYPES.map((type) => (
                  <MenuItem key={type.value} value={type.value}>
                    {type.name}
                  </MenuItem>
                ))}
              </CheckedField>
              <NumberField
                id={controlId(field, "max_display_chars")}
                label="Show at most (characters)"
                value={field.max_display_chars}
                help="Empty: 20000."
                onChange={(value) => update(field, { max_display_chars: value })}
              />
              {field.type !== "metadata" && (
                <CheckedField
                  id={controlId(field, "span_granularity")}
                  select
                  label="Marking selects"
                  value={field.span_granularity || "symbol"}
                  help="Used when annotators mark words."
                  onChange={(e) => update(field, { span_granularity: e.target.value })}
                >
                  {MARKING.map((way) => (
                    <MenuItem key={way.value} value={way.value}>
                      {way.name}
                    </MenuItem>
                  ))}
                </CheckedField>
              )}
              <CheckedField
                id={controlId(field, "help")}
                label="Help text (optional)"
                multiline
                sx={{ gridColumn: "1 / -1" }}
                value={field.description || ""}
                hint={tooLong(field.description, 500)}
                onChange={(e) => update(field, { description: e.target.value })}
              />
              <CheckedBox
                id={controlId(field, "primary")}
                label="Main text"
                radio
                name="schema-primary-field"
                checked={primary?.id === field.id}
                disabled={field.type === "metadata"}
                onChange={() => update(field, { primary: true })}
              />
            </Box>
          </Box>
        );
      })}
      {!fields.length && (
        <Typography variant="body2" sx={{ mb: 2 }}>
          No fields yet. A form needs at least one text field.
        </Typography>
      )}
      {locks.on ? (
        <LockNote>Fields cannot be added: the tasks hold the text of the fields there are.</LockNote>
      ) : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
          {columns.length > 0 && (
            <TextField
              id="schema-add-column"
              select
              label="Add a dataset column"
              size="small"
              value=""
              sx={{ width: { xs: "100%", sm: 320 } }}
              onChange={(e) => {
                newRow();
                dispatch({ type: "addField", column: columns.find((c) => c.key === e.target.value) });
              }}
              SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 360, maxWidth: "calc(100vw - 32px)" } } } }}
            >
              {columns.map((column) => (
                <MenuItem key={column.key} value={column.key}>
                  <ColumnChoice column={column} used={used.has(column.key)} />
                </MenuItem>
              ))}
            </TextField>
          )}
          <AddButton
            id={ADD_FIELD}
            startIcon={<AddIcon />}
            onClick={() => {
              newRow();
              dispatch({ type: "addField" });
            }}
          >
            Add a field by hand
          </AddButton>
        </Box>
      )}
    </Box>
  );
};

FieldListEditor.propTypes = {
  state: PropTypes.shape({ nextId: PropTypes.number.isRequired, fields: PropTypes.array.isRequired }).isRequired,
  columns: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string.isRequired })).isRequired,
  dispatch: PropTypes.func.isRequired,
  focus: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
};

export default FieldListEditor;
