import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { Box, Button, MenuItem, TextField, Typography } from "@mui/material";
import GetWorkspaceAPI from "../../../../redux/actions/api/Organization/GetWorkspace";
import callApi from "./callApi";

const Why = ({ children }) => (
  <Typography variant="body2" sx={{ maxWidth: "70ch" }}>
    {children}
  </Typography>
);

Why.propTypes = { children: PropTypes.node.isRequired };

/**
 * From a dataset to the create-project page with that dataset chosen and the custom questions open (card P2-2b). A
 * project belongs to a workspace, so it asks which one when there are several.
 */
const CreateFromDataset = ({ datasetId }) => {
  const [answer, setAnswer] = useState(null);
  const [picked, setPicked] = useState("");

  useEffect(() => {
    let live = true;
    // the workspaces the person may create projects in: a manager's own, all of the organisation's for its owner
    callApi(new GetWorkspaceAPI()).then((result) => live && setAnswer(result));
    return () => {
      live = false;
    };
  }, []);

  if (!answer) return <Why>Reading your workspaces.</Why>;
  if (answer.status === 403) {
    return <Why>To make a project from this dataset, ask a workspace manager or the organisation&apos;s owner.</Why>;
  }
  if (!answer.ok || !Array.isArray(answer.data)) {
    return <Why>Your workspaces could not be read, so there is no link to a new project. Reload to try again.</Why>;
  }
  const rows = answer.data.filter((workspace) => !workspace.is_archived);
  if (!rows.length) return <Why>There is no workspace to create the project in.</Why>;

  const workspaceId = rows.length === 1 ? rows[0].id : picked;
  const label = "Create a project from this dataset";
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
      {rows.length > 1 && (
        <TextField
          id="create-from-dataset-workspace"
          select
          size="small"
          label="Workspace of the new project"
          value={picked}
          sx={{ width: { xs: "100%", sm: 320 } }}
          onChange={(e) => setPicked(e.target.value)}
        >
          {rows.map((workspace) => (
            <MenuItem key={workspace.id} value={workspace.id} sx={{ whiteSpace: "normal" }}>
              {workspace.workspace_name}
            </MenuItem>
          ))}
        </TextField>
      )}
      {workspaceId ? (
        <Button
          component={Link}
          to={`/create-annotation-project/${workspaceId}?dataset=${encodeURIComponent(datasetId)}`}
          variant="outlined"
        >
          {label}
        </Button>
      ) : (
        <Button variant="outlined" disabled>
          {label}
        </Button>
      )}
    </Box>
  );
};

CreateFromDataset.propTypes = { datasetId: PropTypes.string.isRequired };

export default CreateFromDataset;
