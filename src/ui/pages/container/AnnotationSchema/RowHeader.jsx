import React from "react";
import PropTypes from "prop-types";
import { Box, IconButton, Typography } from "@mui/material";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { downId, upId } from "./layout";

const target = { width: 44, height: 44 };

/** The name of a row ("Question 2") with its Move up, Move down and Remove buttons. */
const RowHeader = ({ row, index, count, noun, headingId, level = "h3", focus, onMove, onRemove, removeDisabled }) => {
  const what = `${noun.toLowerCase()} ${index + 1}`;
  // the focus stays on the pressed button, or goes to the other one when the row reached an end
  const move = (by) => {
    focus(by < 0 ? upId(row) : downId(row), by < 0 ? downId(row) : upId(row));
    onMove(by);
  };
  return (
    <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", mb: 1 }}>
      <Typography id={headingId} component={level} variant="subtitle2" sx={{ fontWeight: 700, mr: "auto" }}>
        {`${noun} ${index + 1}`}
      </Typography>
      <IconButton id={upId(row)} sx={target} aria-label={`Move ${what} up`} title="Move up" disabled={index === 0} onClick={() => move(-1)}>
        <ArrowUpwardIcon fontSize="small" />
      </IconButton>
      <IconButton
        id={downId(row)}
        sx={target}
        aria-label={`Move ${what} down`}
        title="Move down"
        disabled={index === count - 1}
        onClick={() => move(1)}
      >
        <ArrowDownwardIcon fontSize="small" />
      </IconButton>
      <IconButton sx={target} aria-label={`Remove ${what}`} title="Remove" disabled={removeDisabled} onClick={onRemove}>
        <DeleteOutlineIcon fontSize="small" />
      </IconButton>
    </Box>
  );
};

RowHeader.propTypes = {
  row: PropTypes.shape({ id: PropTypes.string.isRequired }).isRequired,
  index: PropTypes.number.isRequired,
  count: PropTypes.number.isRequired,
  noun: PropTypes.string.isRequired,
  headingId: PropTypes.string.isRequired,
  level: PropTypes.string,
  focus: PropTypes.func.isRequired,
  onMove: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
  removeDisabled: PropTypes.bool,
};

export default RowHeader;
