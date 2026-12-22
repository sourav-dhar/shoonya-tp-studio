import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import CreateProjectAPI from "../../../../redux/actions/api/ProjectDetails/CreateProject";
import callApi from "./callApi";

const CUSTOM_TYPE = "CustomAnnotation";
// only a 4xx says that nothing was made: the server stores the project before it queues the tasks
const UNKNOWN =
  "The server did not answer properly, so the project may or may not exist. Look in the workspace before you try again.";

/**
 * Creating a project with custom questions. The request is the page's own, plus the form as `annotation_schema`. It is
 * sent with `callApi`, because APITransport drops the server's problems of a refusal (K-p2-1a-1).
 */
export default function useCustomProject(projectType) {
  const navigate = useNavigate();
  const [step, setStep] = useState(null); // {schema, valid, presetId} from the builder
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState(null);
  const [discard, setDiscard] = useState(null); // the change that waits for "Discard it"
  // the project's target language ("" for none), apart from the page's own for the fixed types
  const [language, setLanguage] = useState("");
  const sending = useRef(false);
  const here = useRef(true);
  const active = projectType === CUSTOM_TYPE;
  const { title, instructions, fields, questions } = step?.schema || {};
  const built = active && Boolean(title || instructions || fields?.length || questions?.length);

  useEffect(() => setRefusal(null), [projectType]);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  /** Makes a change that takes the builder off the page, after asking if something was built in it. */
  const guard = (change) => (built ? setDiscard(() => change) : change());
  const ask = {
    open: Boolean(discard),
    onYes: () => {
      discard();
      setDiscard(null);
      setStep(null);
    },
    onNo: () => setDiscard(null),
  };

  const create = async (request) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setRefusal(null);
    const body = { ...request, annotation_schema: step.schema };
    // the server makes the form itself, and the page has no control for the rest in a custom project
    ["label_config", "automatic_annotation_creation_mode", "src_language", "tgt_language"].forEach(
      (key) => delete body[key]
    );
    if (step.presetId) body.preset_id = step.presetId;
    if (language) body.tgt_language = language;
    const { status, ok, data } = await callApi(new CreateProjectAPI(body));
    // the person has gone elsewhere: nothing may pull them back
    if (!here.current) return;
    if (ok && data?.id) {
      // as for the other types: open the new project with a fresh page
      navigate(`/projects/${data.id}`, { replace: true });
      window.location.reload();
      return;
    }
    sending.current = false;
    setBusy(false);
    const refused = status >= 400 && status < 500;
    const said = data?.message || data?.detail;
    setRefusal({
      message: refused ? `The project was not created.${said ? ` ${said}` : ""}` : UNKNOWN,
      problems: Array.isArray(data?.problems) ? data.problems : [],
      more: data?.more || 0,
      sent: JSON.stringify(step.schema),
    });
  };

  return { active, ready: active && Boolean(step?.valid) && !busy, busy, refusal, setStep, create, guard, ask, language, setLanguage };
}

/**
 * `?dataset=<id>` on the create page (the link after an import): choose the category, the custom type and that dataset,
 * one after the other, as the lists become known. Each is done once, so the person can change them.
 */
export function useDatasetFromAddress({ types, domain, type, datasets, setDomain, selectType, selectDatasets }) {
  const [params] = useSearchParams();
  const wanted = params.get("dataset");
  const done = useRef(0);
  useEffect(() => {
    if (!wanted || !types?.Custom?.includes(CUSTOM_TYPE)) return;
    if (done.current === 0) {
      done.current = 1;
      setDomain("Custom");
    } else if (done.current === 1 && domain === "Custom") {
      done.current = 2;
      selectType(CUSTOM_TYPE);
    } else if (done.current === 2 && type === CUSTOM_TYPE && datasets?.[wanted]) {
      done.current = 3;
      selectDatasets([wanted]);
    }
  }, [types, domain, type, datasets]); // eslint-disable-line react-hooks/exhaustive-deps
}
