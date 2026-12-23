/**
 * What can no longer be changed in the form of a running project (card P2-3): once there are annotations, a row the
 * form already had keeps what its answers refer to (backend annotation_schema/evolution.py, which has the last word).
 */
import React, { createContext, useContext } from "react";
import PropTypes from "prop-types";
import { Box } from "@mui/material";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";

/** `on`: the project has annotations. `row(id)`: that row was in the form before this change. */
export const NO_LOCKS = { on: false, row: () => false };
export const LockContext = createContext(NO_LOCKS);
export const useLocks = () => useContext(LockContext);

/** Why something is locked, beside a lock. */
export const LockNote = ({ children }) => (
  <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start", mb: 2, typography: "body2", color: "text.secondary" }}>
    <LockOutlinedIcon fontSize="small" aria-hidden />
    <span>{children}</span>
  </Box>
);

LockNote.propTypes = { children: PropTypes.node.isRequired };
