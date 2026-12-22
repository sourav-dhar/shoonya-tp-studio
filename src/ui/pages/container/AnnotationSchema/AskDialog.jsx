import React from "react";
import PropTypes from "prop-types";
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material";

/** A yes-or-no question before something typed is thrown away. */
const AskDialog = ({ open, title, text, yes, no, onYes, onNo }) => (
  <Dialog
    open={open}
    onClose={onNo}
    aria-labelledby="schema-ask-title"
    aria-describedby="schema-ask-text"
    // the theme gives every dialog a 360px minimum, which does not fit a 360px phone
    PaperProps={{ sx: { minWidth: 0, borderRadius: "12px" } }}
  >
    <DialogTitle id="schema-ask-title" sx={{ fontWeight: 700 }}>
      {title}
    </DialogTitle>
    <DialogContent>
      <DialogContentText id="schema-ask-text" sx={{ fontSize: "1rem" }}>{text}</DialogContentText>
    </DialogContent>
    <DialogActions sx={{ p: 2, flexWrap: "wrap", gap: 1 }}>
      <Button variant="outlined" onClick={onNo} autoFocus>
        {no}
      </Button>
      <Button variant="contained" onClick={onYes}>
        {yes}
      </Button>
    </DialogActions>
  </Dialog>
);

AskDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  title: PropTypes.string.isRequired,
  text: PropTypes.string.isRequired,
  yes: PropTypes.string.isRequired,
  no: PropTypes.string.isRequired,
  onYes: PropTypes.func.isRequired,
  onNo: PropTypes.func.isRequired,
};

export default AskDialog;
