import React, { useRef, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from "@mui/material";
import CopyToDocumentRecordsAPI from "../../../../redux/actions/api/Dataset/CopyToDocumentRecords";
import CustomButton from "../../component/common/Button";
import callApi from "../AnnotationSchema/callApi";
import { UNANSWERED } from "./useHubJob";

const PATIENCE = { timeoutMs: 30000 };
const NAME_PROBLEM = "Give the new dataset a name of 1 to 200 characters.";

/**
 * For a dataset of another type: copy its items into a new DocumentRecord dataset, which can be asked custom
 * questions. The server copies in the background.
 */
const CopyToDocumentsButton = ({ datasetId, datasetName }) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [state, setState] = useState({});
  const sending = useRef(false);

  const show = () => {
    // a copy that is being made, or was made, is still said after a close: asking again would make a second dataset
    if (!state.busy && !state.made) {
      setName(`${datasetName} (documents)`.slice(0, 200));
      setState({});
    }
    setOpen(true);
  };

  const copy = async (event) => {
    event.preventDefault();
    if (sending.current) return;
    const wanted = name.trim();
    if (!wanted || wanted.length > 200) {
      setState({ nameProblem: NAME_PROBLEM });
      return;
    }
    sending.current = true;
    setState({ busy: true });
    const { status, data } = await callApi(new CopyToDocumentRecordsAPI(datasetId, wanted), PATIENCE);
    sending.current = false;
    if (status === 201 && data?.instance_id) {
      setState({ made: data });
      return;
    }
    const unreached = "The server could not be reached. Look in the list of datasets before trying again.";
    setState({ refusal: UNANSWERED.includes(status) ? unreached : data?.message || data?.detail || "The server refused the request." });
  };

  return (
    <>
      <CustomButton sx={{ width: "100%" }} label="Copy into a document dataset" onClick={show} />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        aria-labelledby="hub-copy-title"
        fullWidth
        maxWidth="sm"
        // the theme gives every dialog a 360px minimum, which does not fit a 360px phone
        PaperProps={{ sx: { minWidth: 0, borderRadius: "12px", m: 2 } }}
      >
        <Box component="form" noValidate onSubmit={copy}>
          <DialogTitle id="hub-copy-title" sx={{ fontWeight: 700 }}>
            Copy into a document dataset
          </DialogTitle>
          <DialogContent>
            {state.made ? (
              <Box role="status">
                <Typography variant="body1" sx={{ overflowWrap: "anywhere" }}>
                  <bdi>{state.made.message}</bdi>
                </Typography>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  The items arrive in the background.
                </Typography>
              </Box>
            ) : (
              <>
                <Typography variant="body2" sx={{ mb: 2 }}>
                  Every item is copied into a new dataset of the DocumentRecord type, for custom questions. This dataset
                  is not changed. An item over 512 KB is left out.
                </Typography>
                <TextField
                  id="hub-copy-name"
                  label="Name of the new dataset"
                  required
                  fullWidth
                  size="small"
                  value={name}
                  error={Boolean(state.nameProblem)}
                  helperText={state.nameProblem}
                  onChange={(event) => setName(event.target.value)}
                  inputProps={{ dir: "auto" }}
                  sx={{ mt: 1 }}
                />
                {state.refusal && (
                  <Alert severity="error" sx={{ mt: 2 }}>
                    <bdi>{state.refusal}</bdi>
                  </Alert>
                )}
              </>
            )}
          </DialogContent>
          <DialogActions sx={{ p: 2, flexWrap: "wrap", gap: 1 }}>
            <Button variant="outlined" onClick={() => setOpen(false)}>
              Close
            </Button>
            {state.made ? (
              <Button component={Link} to={`/datasets/${encodeURIComponent(state.made.instance_id)}`} variant="contained">
                Open the new dataset
              </Button>
            ) : (
              <Button type="submit" variant="contained" aria-disabled={Boolean(state.busy)}>
                Copy
              </Button>
            )}
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
};

CopyToDocumentsButton.propTypes = { datasetId: PropTypes.string.isRequired, datasetName: PropTypes.string.isRequired };

export default CopyToDocumentsButton;
