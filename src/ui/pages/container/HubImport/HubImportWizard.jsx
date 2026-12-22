import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Alert, Box, Card, Typography } from "@mui/material";
import GetDatasetDetailsAPI from "../../../../redux/actions/api/Dataset/GetDatasetDetails";
import callApi from "../AnnotationSchema/callApi";
import PreviewTable from "./PreviewTable";
import Section from "./Section";
import SourceStep from "./SourceStep";
import SubsetStep from "./SubsetStep";
import { choiceOf, configsOf } from "./hubModel";
import useHubJob from "./useHubJob";

const pageStyle = {
  // a stacking level of its own, below the header's: the fields' floating labels scroll under it, not over it
  position: "relative",
  zIndex: 0,
  boxSizing: "border-box",
  maxWidth: "calc(100vw - 40px)",
  p: { xs: 2, md: 5 },
  // one size in text boxes and lists (the theme gives them 20px and 14px); 16px also keeps a phone from zooming in
  "& .MuiInputBase-input, & .MuiSelect-select.MuiSelect-select": { fontSize: "1rem" },
};

const NOTHING_PICKED = { config: "", split: "" };

/** The dataset's name and type, once read. The server checks both again on every request. */
function useDataset(datasetId) {
  const [dataset, setDataset] = useState(null);
  useEffect(() => {
    let live = true;
    setDataset(null);
    callApi(new GetDatasetDetailsAPI(datasetId)).then(({ ok, data }) => {
      if (live && ok) setDataset(data);
    });
    return () => {
      live = false;
    };
  }, [datasetId]);
  return dataset;
}

/**
 * Import from Hugging Face, the first three steps (card P4-3a): check a repository, choose a config and a split, look
 * at the first rows. Mapping, sampling and the import itself are card P4-3b.
 */
const HubImportWizard = () => {
  const { datasetId } = useParams();
  const dataset = useDataset(datasetId);
  const [source, setSource] = useState({ repoId: "", revision: "" });
  const [picked, setPicked] = useState(NOTHING_PICKED);
  const check = useHubJob();
  const preview = useHubJob();

  const inspect = check.phase === "done" ? check.job.inspect : null;
  const configs = useMemo(() => configsOf(inspect?.splits), [inspect]);
  const choice = choiceOf(configs, picked);
  const shown = preview.phase === "done" ? preview.job.preview : null;

  const forget = () => {
    preview.reset();
    setPicked(NOTHING_PICKED);
  };

  const edit = (words) => {
    setSource(words);
    check.reset();
    forget();
  };

  const startCheck = ({ repoId, revision }) => {
    forget();
    check.start({
      dataset_instance_id: Number(datasetId),
      kind: "inspect",
      repo_id: repoId,
      ...(revision && { revision }),
    });
  };

  const choose = (next) => {
    preview.reset();
    setPicked(next);
  };

  const startPreview = () =>
    preview.start({
      dataset_instance_id: Number(datasetId),
      kind: "preview",
      repo_id: check.job.repo_id,
      // the commit that was shown, not wherever the branch is by now
      revision: check.job.revision_sha,
      config: choice.config,
      split: choice.split,
    });

  const otherType = Boolean(dataset?.dataset_type) && dataset.dataset_type !== "DocumentRecord";

  return (
    // the shell's container is 40px wider than the window (content-box padding), so the card is held to the window
    <Card component="main" sx={pageStyle}>
      <Box sx={{ maxWidth: 960 }}>
        <Typography component="h1" variant="h3" sx={{ fontWeight: 700, mb: 1 }}>
          Import from Hugging Face
        </Typography>
        {dataset?.instance_name && (
          <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
            Into the dataset <bdi>{dataset.instance_name}</bdi>
          </Typography>
        )}
      </Box>
      {otherType ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          Import works only for datasets of the DocumentRecord type.
        </Alert>
      ) : (
        <>
          <Box sx={{ maxWidth: 960 }}>
            <SourceStep source={source} onEdit={edit} onCheck={startCheck} task={check} />
            {inspect?.viewer && configs.size > 0 && (
              <SubsetStep
                configs={configs}
                choice={choice}
                onChoose={choose}
                onPreview={startPreview}
                task={preview}
              />
            )}
          </Box>
          {shown && (
            <Section id="hub-preview" title="3. Preview">
              <Typography variant="body2" sx={{ mb: 2, maxWidth: "70ch" }}>
                The first rows as plain text: links cannot be followed, and long values are cut at 1,000 characters.
              </Typography>
              <PreviewTable
                key={preview.job.id}
                columns={shown.columns}
                rows={shown.rows}
                label={`First rows of ${preview.job.config}, ${preview.job.split}`}
              />
              <Alert severity="info" sx={{ mt: 2 }}>
                Choosing columns and starting the import are not built yet. Nothing has been imported.
              </Alert>
            </Section>
          )}
        </>
      )}
    </Card>
  );
};

export default HubImportWizard;
