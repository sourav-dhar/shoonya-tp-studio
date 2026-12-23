/**
 * The answers to one question, counted: a table of its options or levels with the number, the share and a bar. The
 * number is always written out, so the bar adds nothing that a screen reader or a printout would miss. An option that
 * has a colour in the form is drawn in it and the colour is named.
 */
import React from "react";
import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";
import { tokens } from "../../../theme/tokens";
import ColourSwatch, { COLOURS } from "./ColourSwatch";
import { dataTable, numberCell } from "./statsLayout";

/** A share of `total` answers. Something is never shown as nothing, nor almost everything as everything. */
export const share = (part, total) => {
  if (!total) return "–";
  const value = (part / total) * 100;
  if (value > 0 && value < 1) return "<1%";
  if (value > 99 && value < 100) return "99%";
  return `${Math.round(value)}%`;
};

const QuestionStatsTable = ({ question, colours }) => {
  const { type, options, answers } = question;
  if (!answers) return <Typography variant="body2">No answers yet.</Typography>;
  if (!options) {
    return (
      <Typography variant="body2">
        Answers of this kind are not counted by value. Download the answers to read them.
      </Typography>
    );
  }
  const rating = type === "rating";
  return (
    <>
      <Box component="table" sx={dataTable}>
        <Box component="caption">
          {rating ? "Answers per level" : "Answers per option"}
        </Box>
        <thead>
          <tr>
            <th scope="col">{rating ? "Level" : "Option"}</th>
            <Box component="th" scope="col" sx={numberCell}>
              Answers
            </Box>
            <Box component="th" scope="col" sx={numberCell}>
              Share
            </Box>
          </tr>
        </thead>
        <tbody>
          {options.map((option) => {
            const colour = COLOURS.find((c) => c.value === colours?.[option.code]);
            const label = rating && option.label !== option.code ? `${option.code} · ${option.label}` : option.label;
            return (
              <tr key={option.code}>
                <th scope="row">
                  <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 1.5 }}>
                    <span>
                      {label}
                      {option.deprecated && " (removed from the form)"}
                    </span>
                    {colour && <ColourSwatch colour={colour} />}
                  </Box>
                  <Box aria-hidden="true" sx={{ mt: 0.5, height: 10 }}>
                    {option.count > 0 && (
                      <Box
                        data-testid="bar"
                        sx={{
                          height: "100%",
                          minWidth: 3,
                          borderRadius: "0 4px 4px 0",
                          backgroundColor: colour?.hex || tokens.color.forest,
                        }}
                        style={{ width: `${Math.min(100, (option.count / answers) * 100)}%` }}
                      />
                    )}
                  </Box>
                </th>
                <Box component="td" sx={numberCell}>
                  {option.count}
                </Box>
                <Box component="td" sx={numberCell}>
                  {share(option.count, answers)}
                </Box>
              </tr>
            );
          })}
        </tbody>
      </Box>
      {type === "multi_choice" && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          Share of the {answers} answers that ticked the option. More than one can be ticked, so the shares can add up
          to more than 100%.
        </Typography>
      )}
    </>
  );
};

QuestionStatsTable.propTypes = {
  question: PropTypes.shape({
    type: PropTypes.string.isRequired,
    answers: PropTypes.number.isRequired,
    options: PropTypes.arrayOf(
      PropTypes.shape({
        code: PropTypes.string.isRequired,
        label: PropTypes.string.isRequired,
        deprecated: PropTypes.bool,
        count: PropTypes.number.isRequired,
      })
    ),
  }).isRequired,
  /** option code to the name of its colour in the form */
  colours: PropTypes.object,
};

export default QuestionStatsTable;
