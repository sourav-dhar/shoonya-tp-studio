import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { Grid } from "@mui/material";
import GetDatasetDetailsAPI from "../../../../redux/actions/api/Dataset/GetDatasetDetails";
import CustomButton from "../../component/common/Button";
import callApi from "../AnnotationSchema/callApi";

/** Organisation owners and Admins (owner decision D6); the server refuses everybody else. */
const IMPORTERS = [5, 6];

/** The way to the import from a dataset's settings, for a DocumentRecord dataset. */
const ImportFromHubButton = ({ datasetId }) => {
  const navigate = useNavigate();
  const role = useSelector((state) => state?.fetchLoggedInUserData?.data?.role);
  const allowed = IMPORTERS.includes(role);
  const [documents, setDocuments] = useState(false);

  useEffect(() => {
    if (!allowed) return undefined;
    let live = true;
    setDocuments(false);
    callApi(new GetDatasetDetailsAPI(datasetId)).then(({ ok, data }) => {
      if (live) setDocuments(ok && data?.dataset_type === "DocumentRecord");
    });
    return () => {
      live = false;
    };
  }, [allowed, datasetId]);

  if (!allowed || !documents) return null;
  return (
    <Grid item xs={12} sm={5} lg={3}>
      <CustomButton
        sx={{ width: "100%" }}
        label="Import from Hugging Face"
        onClick={() => navigate(`/datasets/${datasetId}/import-from-hub`)}
      />
    </Grid>
  );
};

ImportFromHubButton.propTypes = { datasetId: PropTypes.string.isRequired };

export default ImportFromHubButton;
