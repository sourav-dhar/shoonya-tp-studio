import React, { useRef } from "react";
import PropTypes from "prop-types";
import { Box, Button, MenuItem, TextField, Typography } from "@mui/material";
import Section from "./Section";
import { Group, Select, Tick, optionStyle } from "./fields";
import { MAX_FILTERS, filterOps } from "./importModel";

const MODES = [
  ["spread", "Spread blocks", "Blocks of neighbouring rows from all over the split. The fastest way to a mixed sample."],
  ["random", "Random rows", "Single rows from all over the split. Slow: the dataset viewer is asked once for each."],
  ["head", "First rows", "The first rows of the split, in their order."],
];

const OP_WORDS = {
  min: "is at least",
  max: "is at most",
  len_min: "has at least (characters)",
  len_max: "has at most (characters)",
  equals: "is exactly",
};

const number = { inputMode: "numeric", autoComplete: "off", dir: "ltr" };

/** One condition a row must meet. */
const Filter = ({ filter, place, columns, problems, onChange, onRemove }) => {
  const id = `hub-filter-${filter.id}`;
  const ops = filterOps(columns.find((column) => column.name === filter.column)?.type || "");
  const problem = problems.get(`${id}-value`);
  return (
    <Box
      component="li"
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 1fr)) auto" },
        gap: 1,
        alignItems: "start",
        borderTop: 1,
        borderColor: "divider",
        pt: 2,
        pb: 1,
      }}
    >
      <Select
        id={`${id}-column`}
        label={`Filter ${place} column`}
        value={filter.column}
        error={problems.get(`${id}-column`)}
        onChange={(event) => {
          const column = columns.find((entry) => entry.name === event.target.value);
          onChange({ column: column.name, op: filterOps(column.type)[0], value: "" });
        }}
      >
        {columns.map((column) => (
          <MenuItem key={column.name} value={column.name} sx={optionStyle}>
            <bdi>{column.name}</bdi>
          </MenuItem>
        ))}
      </Select>
      <Select
        id={`${id}-op`}
        label={`Filter ${place} condition`}
        value={filter.op}
        onChange={(event) => onChange({ op: event.target.value })}
      >
        {ops.map((op) => (
          <MenuItem key={op} value={op}>
            {OP_WORDS[op]}
          </MenuItem>
        ))}
      </Select>
      <TextField
        id={`${id}-value`}
        label={`Filter ${place} value`}
        size="small"
        fullWidth
        value={filter.value}
        error={Boolean(problem)}
        helperText={problem || undefined}
        onChange={(event) => onChange({ value: event.target.value })}
        inputProps={{ dir: "auto", autoComplete: "off" }}
      />
      <Button onClick={onRemove} sx={{ justifySelf: "start" }} aria-label={`Remove filter ${place}`}>
        Remove
      </Button>
    </Box>
  );
};

Filter.propTypes = {
  filter: PropTypes.shape({ id: PropTypes.number, column: PropTypes.string, op: PropTypes.string, value: PropTypes.string })
    .isRequired,
  place: PropTypes.number.isRequired,
  columns: PropTypes.array.isRequired,
  problems: PropTypes.instanceOf(Map).isRequired,
  onChange: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
};

/** Step 5: how many rows, chosen how, which of them, and what happens to repeated texts. */
const SampleStep = ({ form, problems, onChange }) => {
  const add = useRef(null);
  const nextId = useRef(1);
  const columns = form.columns.filter((column) => filterOps(column.type).length);
  const mode = MODES.find(([value]) => value === form.mode);

  const addFilter = () => {
    const id = nextId.current;
    nextId.current += 1;
    onChange({ filters: [...form.filters, { id, column: "", op: "", value: "" }] });
    // once it is on the page
    setTimeout(() => document.getElementById(`hub-filter-${id}-column`)?.focus(), 0);
  };
  const change = (id, changes) =>
    onChange({ filters: form.filters.map((filter) => (filter.id === id ? { ...filter, ...changes } : filter)) });
  const remove = (id) => {
    add.current.focus();
    onChange({ filters: form.filters.filter((filter) => filter.id !== id) });
  };

  return (
    <Section id="hub-sample" title="5. Sample and filters">
      <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <TextField
            id="hub-rows"
            label="Rows at most"
            required
            size="small"
            value={form.rowCap}
            error={problems.has("hub-rows")}
            helperText={
              problems.get("hub-rows") || "1 to 20,000. Fewer are saved if filters or repeated texts leave rows out."
            }
            onChange={(event) => onChange({ rowCap: event.target.value.trim() })}
            inputProps={number}
          />
          <Select
            id="hub-mode"
            label="How rows are chosen"
            value={form.mode}
            helperText={mode[2]}
            onChange={(event) => onChange({ mode: event.target.value })}
          >
            {MODES.map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </Select>
          {form.mode !== "head" && (
            <TextField
              id="hub-seed"
              label="Seed"
              size="small"
              value={form.seed}
              error={problems.has("hub-seed")}
              helperText={problems.get("hub-seed") || "Note it down: the same seed picks the same rows again."}
              onChange={(event) => onChange({ seed: event.target.value.trim() })}
              inputProps={number}
            />
          )}
        </Box>
        <Group title="Filters">
          <Typography variant="body2" sx={{ mb: 1 }}>
            {columns.length
              ? "A row is taken only if it passes every filter."
              : "No column of this subset can be filtered."}
          </Typography>
          <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
            {form.filters.map((filter, index) => (
              <Filter
                key={filter.id}
                filter={filter}
                place={index + 1}
                columns={columns}
                problems={problems}
                onChange={(changes) => change(filter.id, changes)}
                onRemove={() => remove(filter.id)}
              />
            ))}
          </Box>
          {columns.length > 0 && (
            <Button ref={add} variant="outlined" onClick={addFilter} disabled={form.filters.length >= MAX_FILTERS}>
              Add a filter
            </Button>
          )}
        </Group>
        <Group title="Repeated texts">
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1, alignItems: "flex-start" }}>
            <Tick
              checked={form.exact}
              onChange={(event) => onChange({ exact: event.target.checked })}
              label="Skip a row whose text is already in the dataset"
            />
            <Tick
              checked={form.near}
              onChange={(event) => onChange({ near: event.target.checked })}
              label="Also skip a text that is nearly the same as one there"
            />
          </Box>
        </Group>
      </Box>
    </Section>
  );
};

SampleStep.propTypes = {
  form: PropTypes.shape({
    columns: PropTypes.array.isRequired,
    rowCap: PropTypes.string.isRequired,
    mode: PropTypes.string.isRequired,
    seed: PropTypes.string.isRequired,
    filters: PropTypes.array.isRequired,
    exact: PropTypes.bool.isRequired,
    near: PropTypes.bool.isRequired,
  }).isRequired,
  problems: PropTypes.instanceOf(Map).isRequired,
  onChange: PropTypes.func.isRequired,
};

export default SampleStep;
