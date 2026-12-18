import OutlinedTextField from "../common/OutlinedTextField";
import { parseBatchNumbers } from "../../../../utils/batchNumbers";

export const BATCH_NUMBER_HELP =
  "Enter batch numbers as digits separated by commas, or ranges such as 5-8 (for example 1,2,5-8).";

// The "Enter Batch Number" field of the project-creation form. A value that parseBatchNumbers rejects used to
// disappear silently (no sampling parameters were sent); now the field says what it accepts.
const BatchNumberField = ({ value, onChange }) => {
  const invalid = parseBatchNumbers(value) === null;
  return (
    <OutlinedTextField
      fullWidth
      value={value}
      error={invalid}
      helperText={invalid ? BATCH_NUMBER_HELP : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  );
};

export default BatchNumberField;
