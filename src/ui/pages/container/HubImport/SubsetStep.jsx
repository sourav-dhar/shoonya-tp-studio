import React, { useRef } from "react";
import PropTypes from "prop-types";
import { Autocomplete, Box, Button, MenuItem, TextField, Typography, createFilterOptions } from "@mui/material";
import JobStatus from "./JobStatus";
import Section from "./Section";
import { count, rowsText } from "./hubModel";

/** A repository may have thousands of configs: the list shows this many, and typing finds the others. */
const SHOWN = 100;
const filterOptions = createFilterOptions({ limit: SHOWN });

/** Step 2: one config and one split of the checked repository, then its first rows. */
const SubsetStep = ({ configs, choice, onChoose, onPreview, task }) => {
  const button = useRef(null);
  const ready = Boolean(choice.entry);
  const splits = configs.get(choice.config) || [];

  const submit = (event) => {
    event.preventDefault();
    if (ready && !task.busy) onPreview();
  };

  const cancel = () => {
    button.current.focus();
    task.cancel();
  };

  return (
    <Section id="hub-subset" title="2. Subset">
      <Box component="form" noValidate onSubmit={submit} sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Autocomplete
          id="hub-config"
          options={[...configs.keys()]}
          value={choice.config || null}
          onChange={(_, config) => onChoose({ config: config || "", split: "" })}
          filterOptions={filterOptions}
          readOnly={task.busy}
          size="small"
          renderOption={(props, option) => (
            <Box component="li" {...props} key={option} sx={{ overflowWrap: "anywhere" }}>
              <bdi>{option}</bdi>
            </Box>
          )}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Config"
              helperText={configs.size > SHOWN ? `Type to find one of the ${count(configs.size)}.` : undefined}
            />
          )}
        />
        {/* only once there is something to choose from: a greyed-out box is hard to read and says nothing */}
        {splits.length > 0 && (
          <TextField
            id="hub-split"
            select
            label="Split"
            size="small"
            value={choice.split}
            inputProps={{ readOnly: task.busy }}
            onChange={(event) => onChoose({ config: choice.config, split: event.target.value })}
          >
            {splits.map((entry) => (
              <MenuItem key={entry.split} value={entry.split}>
                <bdi>{entry.split}</bdi>
              </MenuItem>
            ))}
          </TextField>
        )}
        {choice.entry && (
          <Typography variant="body2" role="status">
            {rowsText(choice.entry)}
          </Typography>
        )}
        <Typography variant="body2">One import takes at most 20,000 rows.</Typography>
        <Box>
          <Button ref={button} type="submit" variant="contained" disabled={!ready} aria-disabled={!ready || task.busy}>
            Preview the first rows
          </Button>
        </Box>
      </Box>
      <JobStatus kind="preview" task={task} onCancel={cancel} />
    </Section>
  );
};

SubsetStep.propTypes = {
  configs: PropTypes.instanceOf(Map).isRequired,
  choice: PropTypes.shape({ config: PropTypes.string, split: PropTypes.string, entry: PropTypes.object }).isRequired,
  onChoose: PropTypes.func.isRequired,
  onPreview: PropTypes.func.isRequired,
  task: PropTypes.object.isRequired,
};

export default SubsetStep;
