import React from "react";
import PropTypes from "prop-types";
import { Alert, Box, Link } from "@mui/material";

const WORDS = {
  any_of: "answers",
  code: "code",
  colour: "colour",
  description: "help text",
  hotkey: "key",
  instructions: "instructions",
  integer: "whole numbers only",
  label: "label",
  labels: "labels",
  layout: "shown as",
  max: "largest",
  max_chars: "most characters",
  max_display_chars: "show at most",
  max_selected: "most answers",
  max_spans: "most spans",
  min: "smallest",
  min_selected: "fewest answers",
  multiple_labels_per_span: "several labels",
  name: "name",
  options: "options",
  placeholder: "hint in the box",
  prefill_field: "starting text",
  primary: "main text",
  publishable: "publishing",
  required: "required",
  rows: "lines shown",
  source: "column",
  span_granularity: "marking",
  step: "step",
  suggestion_field: "suggestion",
  suggestion_score_field: "suggestion's score",
  target: "text marked",
  title: "title",
  type: "type",
  visible_when: "condition",
  widget: "shown as",
};

/** A part of a path: a list index is dropped, a scale level kept, a key the form has no word for said as it is. */
export function word(part) {
  const level = /^scale_labels\["(\d+)"\]$/.exec(part);
  if (level) return `words for ${level[1]}`;
  if (part.startsWith("scale_labels")) return "words under the numbers";
  if (part.includes('["')) return "unknown key";
  const key = part.replace(/\[\d+\]/g, "");
  return Object.prototype.hasOwnProperty.call(WORDS, key) ? WORDS[key] : key;
}

/** A server path such as `questions[1].options[0].code` in the words on the screen. */
export function placeOf(path, schema) {
  const match = /^(fields|questions)\[(\d+)\](?:\.(options|labels)\[(\d+)\])?(?:\.(.*)|(\[".*))?$/.exec(path);
  if (!match) {
    if (path === "fields") return "Fields";
    if (path === "questions") return "Questions";
    if (path === "title") return "Form title";
    return path ? word(path).replace(/^./, (c) => c.toUpperCase()) : "The form";
  }
  const [, list, at, options, optionAt, below, masked] = match;
  const rest = below || masked;
  const title = schema[list]?.[Number(at)]?.title;
  const parts = [`${list === "fields" ? "Field" : "Question"} ${Number(at) + 1}${title ? ` (${title})` : ""}`];
  if (options) parts.push(`${options === "labels" ? "label" : "option"} ${Number(optionAt) + 1}`);
  if (rest) parts.push(rest.split(".").map(word).join(" "));
  return parts.join(", ");
}

/** A place to go to: a link that moves the focus, so it is a button. */
const linkStyle = { textAlign: "left", verticalAlign: "top", color: "inherit", font: "inherit", py: 0.25 };

/**
 * What the server said, in one place (each problem is also beside its control). `places[i]` holds the ids the `i`th
 * problem leads to, or null when there is nowhere to go (the whole form, a row that was removed).
 */
const ProblemSummary = ({ result, schema, places, onGo }) => (
  <Alert severity="error" sx={{ alignSelf: "stretch", "& .MuiAlert-message": { minWidth: 0 } }}>
    <Box component="p" sx={{ m: 0, fontWeight: 700 }}>
      {result.message}
    </Box>
    {result.problems.length > 0 && (
      <Box component="ul" sx={{ mt: 1, mb: 0, pl: 2.5, overflowWrap: "anywhere" }}>
        {result.problems.map((problem, index) => {
          const text = `${placeOf(problem.path, schema)}: ${problem.message}`;
          return (
            // eslint-disable-next-line react/no-array-index-key
            <li key={index}>
              {places[index] ? (
                <Link component="button" type="button" underline="always" sx={linkStyle} onClick={() => onGo(places[index])}>
                  {text}
                </Link>
              ) : (
                text
              )}
            </li>
          );
        })}
      </Box>
    )}
    {result.more > 0 && <Box sx={{ mt: 1 }}>{`And ${result.more} more.`}</Box>}
  </Alert>
);

ProblemSummary.propTypes = {
  result: PropTypes.shape({
    message: PropTypes.string,
    problems: PropTypes.arrayOf(PropTypes.shape({ path: PropTypes.string, message: PropTypes.string })),
    more: PropTypes.number,
  }).isRequired,
  schema: PropTypes.shape({ fields: PropTypes.array, questions: PropTypes.array }).isRequired,
  places: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.string)).isRequired,
  onGo: PropTypes.func.isRequired,
};

export default ProblemSummary;
