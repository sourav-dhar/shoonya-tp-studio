import React, { useRef } from "react";
import PropTypes from "prop-types";
import { Box, FormControl, FormLabel, MenuItem } from "@mui/material";
import { CheckedBox, CheckedField, NumberField } from "./Checked";
import { controlId, grid, groupLabel } from "./layout";
import SuggestionSettings from "./SuggestionSettings";

const LAYOUTS = [
  { value: "radio", name: "A list" },
  { value: "inline", name: "In one row" },
  { value: "dropdown", name: "Dropdown" },
];

/** The ends a rating's scale may have (backend spec.py, parse_rating). */
const SCALE_FROM = [0, 1];
const SCALE_TO = [2, 3, 4, 5, 6, 7, 8, 9, 10];

/** A list whose empty value is a choice of its own, shown in the box. */
const shownWhenEmpty = { SelectProps: { displayEmpty: true }, InputLabelProps: { shrink: true } };

const isTextField = (field) => field.type !== "metadata";

/** The choice of a field of the record. A field that was chosen and is no longer a text field stays, marked. */
const FieldChoice = ({ fields, value, empty, ...props }) => {
  const listed = fields.filter((f) => isTextField(f) || f.id === value);
  return (
    <CheckedField
      {...props}
      {...shownWhenEmpty}
      select
      value={value || ""}
    >
      <MenuItem value="">{empty}</MenuItem>
      {listed.map((field) => (
        <MenuItem key={field.id} value={field.id} sx={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>
          {`${field.title || field.name}${isTextField(field) ? "" : " (not a text field)"}`}
        </MenuItem>
      ))}
    </CheckedField>
  );
};

FieldChoice.propTypes = {
  id: PropTypes.string.isRequired,
  fields: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.string, type: PropTypes.string })).isRequired,
  value: PropTypes.string,
  empty: PropTypes.string.isRequired,
};

/** The words under the numbers of a rating, one box for each level. */
const ScaleWords = ({ question, update }) => {
  const min = question.min ?? 1;
  const max = question.max ?? 5;
  const count = Number.isInteger(min) && Number.isInteger(max) ? Math.min(max - min + 1, 11) : 0;
  const levels = Array.from({ length: Math.max(count, 0) }, (_, i) => min + i);
  return (
    <FormControl component="fieldset" sx={{ gridColumn: "1 / -1", minWidth: 0 }}>
      <FormLabel component="legend" sx={groupLabel}>
        Words under the numbers (optional)
      </FormLabel>
      <Box sx={grid("repeat(2, minmax(0, 1fr))", "repeat(3, minmax(0, 1fr))")}>
        {levels.map((level) => {
          const text = question.scale_labels?.[level] || "";
          const long = [...text].length > 100 ? `Too long: ${[...text].length} of 100 characters.` : "";
          return (
            <CheckedField
              key={level}
              id={controlId(question, `scale-${level}`)}
              label={`Words for ${level}`}
              value={text}
              hint={long}
              onChange={(e) => update({ scale_labels: { ...question.scale_labels, [level]: e.target.value } })}
            />
          );
        })}
      </Box>
    </FormControl>
  );
};

ScaleWords.propTypes = {
  question: PropTypes.shape({ id: PropTypes.string, min: PropTypes.any, max: PropTypes.any, scale_labels: PropTypes.object })
    .isRequired,
  update: PropTypes.func.isRequired,
};

/** The settings of the question's type (spec B.2). The limits are the server's; lists only offer what it takes. */
const QuestionSettings = ({ state, question, update, locked }) => {
  const id = (part) => controlId(question, part);
  // answers already given are compared with a suggestion: what decides how its column is read stays
  const fixed = locked && question.keptSuggestion;
  const number = (key, label, props) => (
    <NumberField id={id(key)} label={label} value={question[key]} onChange={(v) => update({ [key]: v })} {...props} />
  );
  const list = (key, label, value, onChange, items, props) => (
    <CheckedField id={id(key)} select label={label} value={value} onChange={(e) => onChange(e.target.value)} {...props}>
      {items.map((item) => (
        <MenuItem key={item.value} value={item.value} disabled={item.disabled}>
          {item.name}
        </MenuItem>
      ))}
    </CheckedField>
  );
  const { type } = question;
  const stars = question.widget === "stars";
  const fromZero = question.min === 0;
  // a span question always says which text is marked; another only when the form it came from points elsewhere. The
  // list then stays, also set back to the main text: taking it away would drop the keyboard focus on it
  const pointed = useRef(false);
  if (question.target) pointed.current = true;
  const target = (type === "span_labels" || pointed.current) && (
    <FieldChoice
      id={id("target")}
      locked={locked}
      label={type === "span_labels" ? "Mark words in" : "About the text in"}
      fields={state.fields}
      value={question.target}
      empty="The main text"
      onChange={(e) => update({ target: e.target.value || undefined })}
    />
  );

  return (
    <Box sx={{ ...grid("repeat(2, minmax(0, 1fr))"), mt: 2, "&:empty": { display: "none" } }}>
      {type === "single_choice" &&
        list("layout", "Shown as", question.layout || "radio", (v) => update({ layout: v }), LAYOUTS)}
      {type === "multi_choice" && (
        <>
          {number("min_selected", "Fewest answers", { help: "Empty: no minimum.", locked: fixed })}
          {number("max_selected", "Most answers", { help: "Empty: no limit.", locked: fixed })}
        </>
      )}
      {type === "rating" && (
        <>
          {list(
            "min",
            "From",
            question.min ?? 1,
            (v) => update({ min: v }),
            SCALE_FROM.map((n) => ({
              value: n,
              name: n === 0 && stars ? "0 (not with stars)" : String(n),
              disabled: n === 0 && stars,
            })),
            { locked: fixed }
          )}
          {list(
            "max",
            "To",
            question.max ?? 5,
            (v) => update({ max: v }),
            SCALE_TO.map((n) => ({ value: n, name: String(n) })),
            { locked: fixed }
          )}
          {list("widget", "Shown as", question.widget || "scale", (v) => update({ widget: v }), [
            { value: "scale", name: "Numbers" },
            {
              value: "stars",
              name: fromZero ? "Stars (the scale must start at 1)" : "Stars",
              disabled: fromZero,
            },
          ], { locked })}
          {!stars && <ScaleWords question={question} update={update} />}
        </>
      )}
      {type === "number" && (
        <>
          {/* "text": the decimal keypad of some phones has no minus sign */}
          {number("min", "Smallest allowed", { inputMode: "text", help: "Empty: no limit." })}
          {number("max", "Largest allowed", { inputMode: "text", help: "Empty: no limit." })}
          {number("step", "Step", { inputMode: "decimal", help: "Empty: any step." })}
          <CheckedBox
            id={id("integer")}
            label="Whole numbers only"
            checked={Boolean(question.integer)}
            onChange={(e) => update({ integer: e.target.checked })}
          />
        </>
      )}
      {type === "text" && (
        <>
          {number("rows", "Lines shown", { help: "Empty: 3." })}
          {number("max_chars", "Most characters", { help: "Empty: 2000." })}
          <CheckedField
            id={id("placeholder")}
            label="Hint inside the box (optional)"
            value={question.placeholder || ""}
            hint={[...(question.placeholder || "")].length > 100 ? "Too long: at most 100 characters." : ""}
            onChange={(e) => update({ placeholder: e.target.value })}
          />
          <FieldChoice
            id={id("prefill_field")}
            locked={locked}
            label="Start with the text of"
            fields={state.fields}
            value={question.prefill_field}
            empty="Nothing (an empty box)"
            onChange={(e) => update({ prefill_field: e.target.value || undefined })}
          />
          {target}
        </>
      )}
      {type !== "text" && target}
      {type === "span_labels" && (
        <>
          {number("max_spans", "Most spans", { help: "Empty: 100." })}
          <CheckedBox
            id={id("multiple_labels_per_span")}
            label="A span can have several labels"
            checked={Boolean(question.multiple_labels_per_span)}
            onChange={(e) => update({ multiple_labels_per_span: e.target.checked })}
          />
        </>
      )}
      {["single_choice", "multi_choice", "rating"].includes(type) && (
        <SuggestionSettings state={state} question={question} update={update} locked={locked} />
      )}
    </Box>
  );
};

QuestionSettings.propTypes = {
  state: PropTypes.shape({ fields: PropTypes.array.isRequired }).isRequired,
  question: PropTypes.shape({
    id: PropTypes.string.isRequired,
    type: PropTypes.string.isRequired,
    layout: PropTypes.string,
    widget: PropTypes.string,
    min: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    max: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    target: PropTypes.string,
    prefill_field: PropTypes.string,
    placeholder: PropTypes.string,
    integer: PropTypes.bool,
    multiple_labels_per_span: PropTypes.bool,
    keptSuggestion: PropTypes.bool,
  }).isRequired,
  update: PropTypes.func.isRequired,
  locked: PropTypes.bool,
};

export default QuestionSettings;
