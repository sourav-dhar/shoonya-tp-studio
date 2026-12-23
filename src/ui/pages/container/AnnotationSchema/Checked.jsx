/** Controls that show the server's problem for their own id, linked to it for assistive technology. */
import React, { createContext, useContext, useState } from "react";
import PropTypes from "prop-types";
import { Box, Button, Checkbox, FormControl, FormControlLabel, FormHelperText, Radio, TextField } from "@mui/material";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { readableLabel } from "./layout";

/** `(id) => the server's message for the control with that id, or ""`. */
export const ProblemsContext = createContext(() => "");
export const useProblems = () => useContext(ProblemsContext);
const useProblem = (id) => useProblems()(id);

export const helperId = (id) => `${id}-helper-text`;

/** A box that can be read and focused but not changed: it looks filled, and a list has no arrow. */
const lockedLook = { "& .MuiInputBase-root": { bgcolor: "action.hover" }, "& .MuiSelect-icon": { display: "none" } };

const Locked = () => (
  <>
    <LockOutlinedIcon sx={{ fontSize: "0.875rem", mr: 0.5, verticalAlign: "text-bottom" }} />
    Locked
  </>
);

/** What makes a text box or list read-only. A list's button is told where to read why. */
const lockedProps = (id, { InputProps, SelectProps, sx }) => ({
  InputProps: { ...InputProps, readOnly: true },
  SelectProps: { ...SelectProps, SelectDisplayProps: { "aria-describedby": helperId(id) } },
  sx: [lockedLook, ...[sx].flat()],
});

/**
 * A text box or list. `hint` is what the screen itself has to say (a length, a missing code), `help` a description,
 * `locked` that it can no longer be changed.
 */
export const CheckedField = ({ id, hint, help, locked, ...props }) => {
  const problem = useProblem(id);
  const error = problem || hint;
  return (
    <TextField
      id={id}
      size="small"
      {...props}
      {...(locked ? lockedProps(id, props) : {})}
      error={Boolean(error)}
      helperText={error || (locked ? <Locked /> : help || undefined)}
    />
  );
};

CheckedField.propTypes = {
  id: PropTypes.string.isRequired,
  hint: PropTypes.string,
  help: PropTypes.string,
  locked: PropTypes.bool,
  InputProps: PropTypes.object,
  SelectProps: PropTypes.object,
  sx: PropTypes.oneOfType([PropTypes.object, PropTypes.array]),
};

const NUMBER = /^-?(\d+(\.\d*)?|\.\d+)$/;

/** A box's text as the schema holds it: nothing, a number, or else the text itself (the server says what is wrong). */
export function readNumber(text) {
  const plain = text.trim();
  if (!plain) return undefined;
  // too many digits give Infinity, which would be sent as null ("no limit"): send what was typed instead
  return NUMBER.test(plain) && Number.isFinite(Number(plain)) ? Number(plain) : text;
}

/** A number typed as text, so that "1." and "-" stay as typed on the way to "1.5" and "-2". */
export const NumberField = ({ value, onChange, inputMode = "numeric", ...props }) => {
  const [typed, setTyped] = useState("");
  const shown = readNumber(typed) === value ? typed : String(value ?? "");
  return (
    <CheckedField
      {...props}
      value={shown}
      inputProps={{ inputMode }}
      onChange={(e) => {
        setTyped(e.target.value);
        onChange(readNumber(e.target.value));
      }}
    />
  );
};

NumberField.propTypes = {
  id: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  onChange: PropTypes.func.isRequired,
  inputMode: PropTypes.string,
};

/** A checkbox (or, with `radio`, a radio button) with its problem under it. */
export const CheckedBox = ({ id, label, radio, name, checked, disabled, onChange }) => {
  const problem = useProblem(id);
  const Control = radio ? Radio : Checkbox;
  return (
    <FormControl error={Boolean(problem)} sx={{ minWidth: 0 }}>
      <FormControlLabel
        sx={readableLabel}
        label={label}
        control={
          <Control
            id={id}
            name={name}
            checked={checked}
            disabled={disabled}
            onChange={onChange}
            inputProps={{ "aria-describedby": problem ? helperId(id) : undefined }}
          />
        }
      />
      {problem && <FormHelperText id={helperId(id)}>{problem}</FormHelperText>}
    </FormControl>
  );
};

CheckedBox.propTypes = {
  id: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  radio: PropTypes.bool,
  name: PropTypes.string,
  checked: PropTypes.bool.isRequired,
  disabled: PropTypes.bool,
  onChange: PropTypes.func.isRequired,
};

/** What the server said about a list of rows, or a row, under the button or heading it belongs to. */
export const Problem = ({ id }) => {
  const problem = useProblem(id);
  if (!problem) return null;
  return (
    <FormHelperText error id={helperId(id)} sx={{ mx: 0, mb: 1 }}>
      {problem}
    </FormHelperText>
  );
};

Problem.propTypes = { id: PropTypes.string.isRequired };

/** The button that adds a row, with the problem of the list it adds to. */
export const AddButton = ({ id, children, ...props }) => {
  const problem = useProblem(id);
  return (
    <Box>
      <Button id={id} variant="outlined" aria-describedby={problem ? helperId(id) : undefined} {...props}>
        {children}
      </Button>
      <Problem id={id} />
    </Box>
  );
};

AddButton.propTypes = { id: PropTypes.string.isRequired, children: PropTypes.node.isRequired };
