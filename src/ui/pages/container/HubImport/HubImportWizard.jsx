import React, { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { useParams } from "react-router-dom";
import { Alert, Box, Card, Typography } from "@mui/material";
import GetDatasetDetailsAPI from "../../../../redux/actions/api/Dataset/GetDatasetDetails";
import ListHubJobsAPI from "../../../../redux/actions/api/Hub/ListHubJobs";
import callApi from "../AnnotationSchema/callApi";
import ImportProgress from "./ImportProgress";
import ImportSteps from "./ImportSteps";
import PreviewTable from "./PreviewTable";
import Section from "./Section";
import SourceStep from "./SourceStep";
import SubsetStep from "./SubsetStep";
import { choiceOf, configsOf } from "./hubModel";
import useHubJob, { ACTIVE, UNANSWERED } from "./useHubJob";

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

/**
 * The dataset's name and type: undefined while they are read, null when they may not be (an Admin without the
 * superuser flag). The server checks both again on every request.
 */
function useDataset(datasetId) {
  const [dataset, setDataset] = useState(undefined);
  useEffect(() => {
    let live = true;
    callApi(new GetDatasetDetailsAPI(datasetId)).then(({ ok, data }) => {
      if (live) setDataset(ok ? data : null);
    });
    return () => {
      live = false;
    };
  }, [datasetId]);
  return dataset;
}

/** The import of this dataset that the server has not finished, or nothing. */
async function runningImport(datasetId) {
  const { ok, data } = await callApi(new ListHubJobsAPI(datasetId), { timeoutMs: 30000 });
  return ok ? data?.results?.find((job) => job.kind === "import" && ACTIVE.includes(job.state)) : undefined;
}

/**
 * Import from Hugging Face (cards P4-3a and P4-3b), one page whose steps appear as they become possible: check a
 * repository, choose a config and a split, look at the first rows, map the columns, set the sample, confirm, and
 * watch the import. An import goes on without this page, so one that is still running is shown when it is opened.
 */
const Wizard = ({ datasetId }) => {
  const dataset = useDataset(datasetId);
  const [source, setSource] = useState({ repoId: "", revision: "" });
  const [picked, setPicked] = useState(NOTHING_PICKED);
  const check = useHubJob();
  const preview = useHubJob();
  const importing = useHubJob();

  const inspect = check.phase === "done" ? check.job.inspect : null;
  const configs = useMemo(() => configsOf(inspect?.splits), [inspect]);
  const choice = choiceOf(configs, picked);
  const shown = preview.phase === "done" ? preview.job.preview : null;

  const running = importing.phase === "sending" || importing.phase === "active";
  const otherType = Boolean(dataset?.dataset_type) && dataset.dataset_type !== "DocumentRecord";
  // also when the dataset may not be read: the import routes have their own rule
  const lookForImport = dataset !== undefined && !otherType;

  useEffect(() => {
    if (!lookForImport) return undefined;
    let live = true;
    runningImport(datasetId).then((job) => {
      if (live && job) importing.follow(job);
    });
    return () => {
      live = false;
    };
    // once for each dataset: `follow` leaves a job the page is already watching alone
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasetId, lookForImport]);

  /** What was said of an earlier import goes when the choices above change; a running one stays. */
  const forgetResult = () => {
    if (!running) importing.reset();
  };

  const forget = () => {
    preview.reset();
    setPicked(NOTHING_PICKED);
    forgetResult();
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
    forgetResult();
    setPicked(next);
  };

  const startImport = async (body) => {
    const answer = await importing.start(body);
    // 409: one is running already. No answer: ours may have been made all the same. Show it, if it is this dataset's,
    // and say why: it may be a colleague's
    if (!answer || ![409, ...UNANSWERED].includes(answer.status)) return;
    const job = await runningImport(datasetId);
    if (!job) return;
    const why =
      answer.status === 409
        ? answer.data?.message || "Another import of your organisation is still running."
        : "The server could not be reached.";
    importing.follow(job, `${why} Shown here is the import running into this dataset.`);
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
            </Section>
          )}
          <Box sx={{ maxWidth: 960 }}>
            {shown && (
              <ImportSteps
                key={preview.job.id}
                datasetId={datasetId}
                job={preview.job}
                license={inspect?.license}
                running={running}
                onStart={startImport}
              />
            )}
            {importing.phase !== "idle" && (
              <ImportProgress
                datasetId={datasetId}
                title={shown ? "7. Import" : running ? "Import in progress" : "Import"}
                task={importing}
              />
            )}
          </Box>
        </>
      )}
    </Card>
  );
};

Wizard.propTypes = { datasetId: PropTypes.string.isRequired };

/** A wizard of its own for each dataset: nothing chosen or followed for one is shown under another. */
const HubImportWizard = () => {
  const { datasetId } = useParams();
  return <Wizard key={datasetId} datasetId={datasetId} />;
};

export default HubImportWizard;
