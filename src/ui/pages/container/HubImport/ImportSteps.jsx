import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import GetLanguageChoicesAPI from "../../../../redux/actions/api/ProjectDetails/GetLanguageChoices";
import callApi from "../AnnotationSchema/callApi";
import ConfirmStep from "./ConfirmStep";
import MappingStep from "./MappingStep";
import SampleStep from "./SampleStep";
import { importBody, initialForm, problemsOf } from "./importModel";

const NO_PROBLEMS = new Map();

/** The platform's languages, and a way to ask again when the request failed. */
function useLanguages() {
  const [languages, setLanguages] = useState({ status: "loading", rows: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setLanguages({ status: "loading", rows: [] });
    callApi(new GetLanguageChoicesAPI()).then(({ ok, data }) => {
      if (!live) return;
      setLanguages(ok && Array.isArray(data) ? { status: "ready", rows: data } : { status: "failed", rows: [] });
    });
    return () => {
      live = false;
    };
  }, [attempt]);
  return [languages, () => setAttempt((n) => n + 1)];
}

/**
 * Steps 4 to 6 for one preview: everything chosen here belongs to its columns, so the page gives each preview a
 * component of its own.
 */
const ImportSteps = ({ datasetId, job, license, running, onStart }) => {
  const [form, setForm] = useState(() =>
    initialForm(job.preview.columns, job.preview.rows, Math.floor(Math.random() * 2 ** 31))
  );
  const [acknowledged, setAcknowledged] = useState(false);
  const [tried, setTried] = useState(false);
  const [languages, reread] = useLanguages();
  // said once Start was pressed, and then kept up to date while they are put right
  const problems = tried ? problemsOf(form) : NO_PROBLEMS;
  const change = (changes) => setForm((before) => ({ ...before, ...changes }));

  const start = () => {
    if (running || !acknowledged) return;
    const [first] = problemsOf(form).keys();
    setTried(true);
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    onStart(importBody(form, { datasetId, job }));
  };

  return (
    <>
      <MappingStep form={form} problems={problems} languages={languages} onReread={reread} onChange={change} />
      <SampleStep form={form} problems={problems} onChange={change} />
      <ConfirmStep
        form={form}
        job={job}
        license={license}
        acknowledged={acknowledged}
        onAcknowledge={setAcknowledged}
        problems={problems}
        running={running}
        onStart={start}
      />
    </>
  );
};

ImportSteps.propTypes = {
  datasetId: PropTypes.string.isRequired,
  /** the finished preview job */
  job: PropTypes.shape({
    repo_id: PropTypes.string,
    revision_sha: PropTypes.string,
    config: PropTypes.string,
    split: PropTypes.string,
    preview: PropTypes.shape({ columns: PropTypes.array, rows: PropTypes.array }),
  }).isRequired,
  license: PropTypes.string,
  running: PropTypes.bool.isRequired,
  onStart: PropTypes.func.isRequired,
};

export default ImportSteps;
