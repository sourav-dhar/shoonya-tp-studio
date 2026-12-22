import React from "react";
import PropTypes from "prop-types";
import { Box, Button, FormControlLabel, MenuItem, Radio, TextField, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import RowHeader from "./RowHeader";
import { grid, inputId, readableLabel, rowFrame, tooLong } from "./layout";

const FIELD_TYPES = [
  { value: "text", name: "Short text" },
  { value: "long_text", name: "Long text" },
  { value: "metadata", name: "Detail line" },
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
const FieldListEditor = ({ state, columns, dispatch, focus }) => {
  const { fields } = state;
  const shown = fields.filter((f) => f.type !== "metadata");
  // the server takes the first text field when none is marked
  const primary = shown.find((f) => f.primary) || shown[0];
  const used = new Set(fields.map((f) => f.source || f.name));
  const addId = "schema-add-field";
  const newRow = () => focus(inputId({ id: `r${state.nextId}` }));
  const update = (field, changes) => dispatch({ type: "updateField", id: field.id, changes });

  return (
    <Box>
      {fields.map((field, index) => {
        const headingId = `schema-${field.id}-heading`;
        const keys = columns.map((c) => c.key);
        if (field.source && !keys.includes(field.source)) keys.push(field.source);
        const titleError = tooLong(field.title, 120);
        const nameError = tooLong(field.name, 40);
        return (
          <Box key={field.id} role="group" aria-labelledby={headingId} sx={{ ...rowFrame, mb: 2 }}>
            <RowHeader
              row={field}
              index={index}
              count={fields.length}
              noun="Field"
              headingId={headingId}
              focus={focus}
              onMove={(by) => dispatch({ type: "moveField", id: field.id, by })}
              onRemove={() => {
                focus(addId);
                dispatch({ type: "removeField", id: field.id });
              }}
            />
            <Box sx={grid("repeat(2, minmax(0, 1fr))")}>
              <TextField
                id={inputId(field)}
                label="Title"
                required
                size="small"
                value={field.title}
                error={Boolean(titleError)}
                helperText={titleError || undefined}
                onChange={(e) => update(field, { title: e.target.value })}
              />
              <TextField
                id={`schema-${field.id}-name`}
                label="Name"
                required
                size="small"
                value={field.name}
                error={Boolean(nameError)}
                helperText={nameError || "a-z, 0-9, _"}
                inputProps={{ autoCapitalize: "none", spellCheck: false }}
                onChange={(e) => update(field, { name: e.target.value })}
              />
              <TextField
                id={`schema-${field.id}-source`}
                select={columns.length > 0}
                label="Dataset column"
                size="small"
                value={field.source || ""}
                helperText={field.source ? undefined : "Empty: the field's name is used."}
                inputProps={columns.length ? undefined : { autoCapitalize: "none", spellCheck: false }}
                onChange={(e) => update(field, { source: e.target.value || undefined })}
              >
                {columns.length > 0 &&
                  keys.map((key) => (
                    <MenuItem key={key} value={key}>
                      {key}
                    </MenuItem>
                  ))}
              </TextField>
              <TextField
                id={`schema-${field.id}-type`}
                select
                label="Shown as"
                size="small"
                value={field.type}
                onChange={(e) => update(field, { type: e.target.value })}
              >
                {FIELD_TYPES.map((type) => (
                  <MenuItem key={type.value} value={type.value}>
                    {type.name}
                  </MenuItem>
                ))}
              </TextField>
              <FormControlLabel
                sx={readableLabel}
                label="Main text"
                control={
                  <Radio
                    name="schema-primary-field"
                    checked={primary?.id === field.id}
                    disabled={field.type === "metadata"}
                    onChange={() => update(field, { primary: true })}
                  />
                }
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
        <Button
          id={addId}
          variant="outlined"
          startIcon={<AddIcon />}
          onClick={() => {
            newRow();
            dispatch({ type: "addField" });
          }}
        >
          Add a field by hand
        </Button>
      </Box>
    </Box>
  );
};

FieldListEditor.propTypes = {
  state: PropTypes.shape({ nextId: PropTypes.number.isRequired, fields: PropTypes.array.isRequired }).isRequired,
  columns: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string.isRequired })).isRequired,
  dispatch: PropTypes.func.isRequired,
  focus: PropTypes.func.isRequired,
};

export default FieldListEditor;
