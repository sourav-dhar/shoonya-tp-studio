/**
 * The agreement values of one question, each with what it means in plain words, the number of tasks it rests on, or
 * the server's reason for leaving it out. The server leaves a value out rather than give one from too few tasks, so
 * nothing is worked out or filled in here.
 */
import React from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";
import { tokens } from "../../../theme/tokens";
import { dataTable } from "./statsLayout";

const count = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Two decimals, cut and not rounded: 0.7999 must not be shown, or read, as 0.80. */
const cut = (value) => (Math.floor(value * 100 + 1e-9) / 100).toFixed(2);

/**
 * How to read alpha. The bounds are Krippendorff's: 0.8 and above can be relied on, 0.667 to 0.8 only for careful
 * conclusions (Content Analysis, 2004).
 */
export const readingOfAlpha = (value) => {
  const shown = Number(cut(value));
  if (shown >= 0.8) return "good agreement";
  if (value >= 0.667) return "fair agreement, draw only careful conclusions";
  if (shown > 0) return "low agreement";
  return "no better than chance";
};

const ABOUT_ALPHA =
  "Alpha: 1 means they always agree, 0 means no better than giving out the same answers at random, and below 0 is " +
  "worse than that.";

const percent = (value) => `${Math.floor(value * 100 + 1e-9)}%`;

const MEASURES = {
  percent_agreement: {
    name: "Same answer",
    show: percent,
    about: "How often two annotators gave the same answer on the same task. Some of that happens by luck.",
  },
  alpha: { name: "Agreement beyond luck (Krippendorff's alpha)", alpha: true, about: ABOUT_ALPHA },
  jaccard: {
    name: "Overlap of the ticked options",
    show: percent,
    about:
      "Of the options either of two annotators ticked on a task, the share both ticked, averaged. " +
      "Two who both ticked nothing count as 100%.",
  },
  alpha_ordinal: {
    name: "Agreement beyond luck, by order (alpha, ordinal)",
    alpha: true,
    about: `Ratings far apart in the order count as a bigger disagreement than neighbouring ones. ${ABOUT_ALPHA}`,
  },
  alpha_interval: {
    name: "Agreement beyond luck, by distance (alpha, interval)",
    alpha: true,
    about: "The same, taking the levels as equally spaced numbers.",
  },
  mean_absolute_difference: {
    name: "Average gap between two ratings",
    // a real gap must not read as "0.0 points", which would say they agreed
    show: (value) => (value > 0 && value < 0.05 ? "less than 0.1 points" : `${value.toFixed(1)} points`),
    about: "0 points means they gave the same rating.",
  },
  mean_edit_distance: {
    name: "Difference between two corrected texts",
    show: (value) => `${Math.ceil(value * 100 - 1e-9)}% of the characters`,
    about: "0% means the two texts are the same. Lower is closer.",
  },
};

const REASON_NOTES = {
  "no variation":
    "Every answer compared was the same (for one option: everybody or nobody ticked it), so there is nothing to " +
    "measure it against.",
};

/** A value in words, or why there is none. `soFar` is how many tasks count towards the minimum, when known. */
function Reading({ measure, found, tasks, soFar }) {
  if (typeof found?.value !== "number") {
    const reason = found?.reason || "the server gave no value";
    return (
      <>
        Not shown: {reason}
        {soFar !== undefined ? ` (${soFar} so far)` : ""}.
        {REASON_NOTES[reason] && (
          <Box component="span" sx={{ display: "block" }}>
            {REASON_NOTES[reason]}
          </Box>
        )}
      </>
    );
  }
  const on = tasks === undefined ? "" : ` on ${count(tasks, "task")}`;
  return (
    <Box component="strong">
      {measure.alpha
        ? `alpha ${cut(found.value)}${on}: ${readingOfAlpha(found.value)}`
        : `${measure.show(found.value)}${on}`}
    </Box>
  );
}

Reading.propTypes = {
  measure: PropTypes.object.isRequired,
  found: PropTypes.shape({ value: PropTypes.number, reason: PropTypes.string }),
  tasks: PropTypes.number,
  soFar: PropTypes.number,
};

/** `alpha` of "ticked it or not", option by option. */
function AlphaByOption({ options, values, tasks, minTasks }) {
  // one reason for all of them is said once: ten rows of the same sentence hide the figures around them
  const reasons = new Set(options.map(({ code }) => (typeof values[code]?.value === "number" ? null : values[code]?.reason)));
  const [shared] = reasons;
  if (options.length > 1 && reasons.size === 1 && shared) {
    return (
      <Typography variant="body2" sx={{ mt: 2 }}>
        Agreement on each option is not shown for any option: {shared}.
        {REASON_NOTES[shared] && ` ${REASON_NOTES[shared]}`}
      </Typography>
    );
  }
  return (
    <Box sx={{ mt: 2 }}>
      <Box component="table" sx={dataTable}>
        <Box component="caption">Agreement on each option</Box>
        <thead>
          <tr>
            <th scope="col">Option</th>
            <th scope="col">Alpha and what it means</th>
          </tr>
        </thead>
        <tbody>
          {options.map((option) => {
            const found = values[option.code];
            return (
              <tr key={option.code}>
                <th scope="row">{option.label}</th>
                <td>
                  {typeof found?.value === "number" ? (
                    `${cut(found.value)}: ${readingOfAlpha(found.value)}`
                  ) : (
                    <Reading measure={MEASURES.alpha} found={found} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Box>
      <Typography variant="body2" sx={{ mt: 1 }}>
        For each option: do two annotators agree on whether to tick it? Up to {count(tasks, "task")} answered by two or
        more. An option added or removed part-way uses fewer, never fewer than {minTasks}. {ABOUT_ALPHA}
      </Typography>
    </Box>
  );
}

AlphaByOption.propTypes = {
  options: PropTypes.array.isRequired,
  values: PropTypes.object.isRequired,
  tasks: PropTypes.number.isRequired,
  minTasks: PropTypes.number.isRequired,
};

const AgreementBadge = ({ question, minTasks }) => {
  const { agreement, options, tasks_with_two_or_more: tasks } = question;
  const entries = Object.entries(MEASURES).filter(([key]) => agreement[key]);
  if (!entries.length && !agreement.alpha_by_option) {
    return <Typography variant="body2">Agreement is not measured for this kind of question.</Typography>;
  }
  return (
    <>
      <Box component="dl" sx={{ m: 0 }}>
        {entries.map(([key, measure]) => (
          <Box
            key={key}
            sx={{ borderLeft: `3px solid ${tokens.color.forest}`, pl: 1.5, mb: 2, typography: "body2" }}
          >
            <Box component="dt">{measure.name}</Box>
            <Box component="dd" sx={{ m: 0, fontSize: "1rem" }}>
              <Reading
                measure={measure}
                found={agreement[key]}
                tasks={tasks}
                soFar={tasks < minTasks ? tasks : undefined}
              />
            </Box>
            {measure.about && (
              <Box component="dd" sx={{ m: 0 }}>
                {measure.about}
              </Box>
            )}
          </Box>
        ))}
      </Box>
      {agreement.alpha_by_option && (
        <AlphaByOption options={options || []} values={agreement.alpha_by_option} tasks={tasks} minTasks={minTasks} />
      )}
    </>
  );
};

AgreementBadge.propTypes = {
  question: PropTypes.shape({
    agreement: PropTypes.object.isRequired,
    options: PropTypes.array,
    tasks_with_two_or_more: PropTypes.number.isRequired,
  }).isRequired,
  minTasks: PropTypes.number.isRequired,
};

export default AgreementBadge;
