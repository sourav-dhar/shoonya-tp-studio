import React from "react";
import PropTypes from "prop-types";
import { Alert, Box } from "@mui/material";

const WORDS = {
  any_of: "answers",
  code: "code",
  colour: "colour",
  description: "help text",
  hotkey: "key",
  instructions: "instructions",
  label: "label",
  labels: "labels",
  name: "name",
  options: "options",
  source: "column",
  title: "title",
  type: "type",
  visible_when: "condition",
};

const word = (part) => WORDS[part.replace(/\[\d+\]/g, "")] || part;

/** A server path such as `questions[1].options[0].code` in the words on the screen. */
export function placeOf(path, schema) {
  const match = /^(fields|questions)\[(\d+)\](?:\.(options|labels)\[(\d+)\])?(?:\.(.*))?$/.exec(path);
  if (!match) {
    if (path === "fields") return "Fields";
    if (path === "questions") return "Questions";
    if (path === "title") return "Form title";
    return path ? word(path).replace(/^./, (c) => c.toUpperCase()) : "The form";
  }
  const [, list, at, options, optionAt, rest] = match;
  const title = schema[list]?.[Number(at)]?.title;
  const parts = [`${list === "fields" ? "Field" : "Question"} ${Number(at) + 1}${title ? ` (${title})` : ""}`];
  if (options) parts.push(`${options === "labels" ? "label" : "option"} ${Number(optionAt) + 1}`);
  if (rest) parts.push(rest.split(".").map(word).join(" "));
  return parts.join(", ");
}

/** What the server said, in one place. Card P2-1c also puts each problem beside its control. */
const ProblemSummary = ({ result, schema }) => (
  <Alert severity="error">
    <Box component="p" sx={{ m: 0, fontWeight: 700 }}>
      {result.message}
    </Box>
    {result.problems.length > 0 && (
      <Box component="ul" sx={{ mt: 1, mb: 0, pl: 2.5, overflowWrap: "anywhere" }}>
        {result.problems.map((problem, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <li key={index}>{`${placeOf(problem.path, schema)}: ${problem.message}`}</li>
        ))}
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
};

export default ProblemSummary;
