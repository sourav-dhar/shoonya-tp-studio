import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { Grid } from "@mui/material";
import GetDatasetDetailsAPI from "../../../../redux/actions/api/Dataset/GetDatasetDetails";
import CustomButton from "../../component/common/Button";
import callApi from "../AnnotationSchema/callApi";
import CopyToDocumentsButton from "./CopyToDocumentsButton";

/** Organisation owners and Admins (owner decision D6); the server refuses everybody else. */
const IMPORTERS = [5, 6];

/**
 * The way to the import from a dataset's settings, for a DocumentRecord dataset. A dataset of another type gets the
 * way to such a dataset instead: a copy of its items.
 */
const ImportFromHubButton = ({ datasetId }) => {
  const navigate = useNavigate();
  const role = useSelector((state) => state?.fetchLoggedInUserData?.data?.role);
  const allowed = IMPORTERS.includes(role);
  const [dataset, setDataset] = useState(null);

  useEffect(() => {
    if (!allowed) return undefined;
    let live = true;
    setDataset(null);
    callApi(new GetDatasetDetailsAPI(datasetId)).then(({ ok, data }) => {
      if (live && ok && data?.dataset_type) setDataset(data);
    });
    return () => {
      live = false;
    };
  }, [allowed, datasetId]);

  if (!allowed || !dataset) return null;
  return (
    <Grid item xs={12} sm={5} lg={3}>
      {dataset.dataset_type === "DocumentRecord" ? (
        <CustomButton
          sx={{ width: "100%" }}
          label="Import from Hugging Face"
          onClick={() => navigate(`/datasets/${datasetId}/import-from-hub`)}
        />
      ) : (
        <CopyToDocumentsButton datasetId={datasetId} datasetName={dataset.instance_name || "Dataset"} />
      )}
    </Grid>
  );
};

ImportFromHubButton.propTypes = { datasetId: PropTypes.string.isRequired };

export default ImportFromHubButton;
