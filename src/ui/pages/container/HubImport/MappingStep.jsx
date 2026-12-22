import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, Button, MenuItem, TextField, Typography } from "@mui/material";
import Section from "./Section";
import { Group, Select, Tick, optionStyle } from "./fields";
import { isKept, isScalar, keyOf } from "./importModel";

const option = (value) => (
  <MenuItem key={value} value={value} sx={optionStyle}>
    <bdi>{value}</bdi>
  </MenuItem>
);

/** One column: whether it is kept and the key it is saved under. */
const Column = ({ column, at, text, error, onChange }) => {
  const main = column.name === text;
  const kept = isKept(column, text);
  return (
    <Box
      component="li"
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 1fr) minmax(0, 1fr)" },
        gap: 1,
        alignItems: "start",
        borderTop: 1,
        borderColor: "divider",
        py: 1.5,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Tick
          id={`hub-keep-${at}`}
          checked={kept}
          disabled={main}
          onChange={(event) => onChange({ keep: event.target.checked })}
          label={
            <>
              Keep <bdi>{column.name}</bdi>
            </>
          }
        />
        <Typography variant="caption" component="p" sx={{ pl: "31px", overflowWrap: "anywhere" }}>
          {main && "Main text. "}
          Type: <bdi>{column.type}</bdi>
        </Typography>
      </Box>
      {kept && (
        <TextField
          id={`hub-key-${at}`}
          label="Key"
          size="small"
          fullWidth
          value={keyOf(column, text)}
          error={Boolean(error)}
          helperText={error || undefined}
          onChange={(event) => onChange({ key: event.target.value })}
          inputProps={{
            "aria-label": `Key for ${column.name}`,
            readOnly: main,
            autoCapitalize: "none",
            autoCorrect: "off",
            spellCheck: false,
            dir: "ltr",
          }}
        />
      )}
    </Box>
  );
};

Column.propTypes = {
  column: PropTypes.shape({ name: PropTypes.string, type: PropTypes.string, keep: PropTypes.bool, key: PropTypes.string })
    .isRequired,
  at: PropTypes.number.isRequired,
  text: PropTypes.string.isRequired,
  error: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

/** Step 4: the columns to keep and their keys, the main text, an id column and the language. */
const MappingStep = ({ form, problems, languages, onReread, onChange }) => {
  const kept = form.columns.filter((column) => isKept(column, form.text)).length;
  const changeColumn = (at, changes) =>
    onChange({ columns: form.columns.map((column, i) => (i === at ? { ...column, ...changes } : column)) });

  return (
    <Section id="hub-mapping" title="4. Columns">
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Select
          id="hub-text"
          label="Main text column"
          required
          value={form.text}
          error={problems.get("hub-text")}
          helperText="Saved under the key text. Repeated texts are found by it."
          onChange={(event) => onChange({ text: event.target.value })}
        >
          {form.columns.map((column) => option(column.name))}
        </Select>
        <Select
          id="hub-external"
          label="External id column (optional)"
          value={form.external}
          helperText="The source's own id of a row, if it has one."
          onChange={(event) => onChange({ external: event.target.value })}
        >
          <MenuItem value="">
            <em>None</em>
          </MenuItem>
          {form.columns.filter((column) => isScalar(column.type)).map((column) => option(column.name))}
        </Select>
        <Select
          id="hub-language"
          label="Language of the records"
          required
          value={form.language}
          error={problems.get("hub-language")}
          helperText={languages.status === "loading" ? "Reading the list of languages." : undefined}
          onChange={(event) => onChange({ language: event.target.value })}
        >
          {languages.rows.map(([code, name]) => (
            <MenuItem key={code} value={code}>
              {name}
            </MenuItem>
          ))}
        </Select>
        {languages.status === "failed" && (
          <Alert
            severity="warning"
            action={
              <Button color="inherit" onClick={onReread}>
                Read it again
              </Button>
            }
          >
            The list of languages could not be read.
          </Alert>
        )}
        <Group title="Columns to keep">
          <Typography variant="body2" sx={{ mb: 1 }} role="status">
            {kept} of {form.columns.length} columns kept. A record holds at most 64.
          </Typography>
          {problems.get("hub-keep-0") && (
            <Typography variant="body2" sx={{ mb: 1, color: "error.main" }}>
              {problems.get("hub-keep-0")}
            </Typography>
          )}
          <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
            {form.columns.map((column, at) => (
              <Column
                key={at}
                column={column}
                at={at}
                text={form.text}
                error={problems.get(`hub-key-${at}`)}
                onChange={(changes) => changeColumn(at, changes)}
              />
            ))}
          </Box>
        </Group>
      </Box>
    </Section>
  );
};

MappingStep.propTypes = {
  form: PropTypes.shape({
    columns: PropTypes.array.isRequired,
    text: PropTypes.string.isRequired,
    external: PropTypes.string.isRequired,
    language: PropTypes.string.isRequired,
  }).isRequired,
  problems: PropTypes.instanceOf(Map).isRequired,
  languages: PropTypes.shape({ status: PropTypes.string, rows: PropTypes.array }).isRequired,
  onReread: PropTypes.func.isRequired,
  onChange: PropTypes.func.isRequired,
};

export default MappingStep;
