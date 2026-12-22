import React from "react";
import PropTypes from "prop-types";
import { Box, Checkbox, FormControlLabel, TextField, Typography } from "@mui/material";

/** A list box. The id is on the part that takes the focus, so that a problem can take a person to it. */
export const Select = ({ id, label, error, helperText, children, ...rest }) => (
  <TextField
    id={`${id}-select`}
    select
    fullWidth
    size="small"
    label={label}
    error={Boolean(error)}
    helperText={error || helperText}
    SelectProps={{ SelectDisplayProps: { id }, MenuProps: { PaperProps: { sx: { maxHeight: 320, maxWidth: "90vw" } } } }}
    {...rest}
  >
    {children}
  </TextField>
);

Select.propTypes = {
  id: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  error: PropTypes.string,
  helperText: PropTypes.string,
  children: PropTypes.node,
};

/** An option whose words come from the dataset: text, in its own direction, wrapped. */
export const optionStyle = { whiteSpace: "normal", overflowWrap: "anywhere" };

export const Tick = ({ label, ...rest }) => (
  <FormControlLabel
    sx={{ alignItems: "flex-start", mr: 0, "& .MuiCheckbox-root": { mt: -0.5 } }}
    control={<Checkbox {...rest} />}
    label={
      <Typography variant="body2" component="span" sx={{ overflowWrap: "anywhere" }}>
        {label}
      </Typography>
    }
  />
);

Tick.propTypes = { label: PropTypes.node.isRequired };

/** Controls that belong together, under one legend. */
export const Group = ({ title, children }) => (
  <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
    <Typography component="legend" variant="body1" sx={{ fontWeight: 700, p: 0, mb: 1 }}>
      {title}
    </Typography>
    {children}
  </Box>
);

Group.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node };
