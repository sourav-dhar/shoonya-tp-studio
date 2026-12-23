/**
 * The form of a custom project as the Questions page starts from it (card P2-3): GET /projects/<id>/schema/ and the
 * project's details. The server's marks of what was removed are taken out of the draft (the server refuses them), and
 * the names and codes they held are kept apart so that new rows are not given them.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import GetProjectDetailsAPI from "../../../../redux/actions/api/ProjectDetails/GetProjectDetails";
import GetProjectSchemaAPI from "../../../../redux/actions/api/AnnotationSchema/GetProjectSchema";
import callApi from "./callApi";
import { withoutServerMarks } from "./formFile";
import { emptySchema, schemaReducer, toSchema } from "./schemaModel";

/** `{questions: [names], codes: {question: [codes]}}` of what the stored schema keeps as removed. */
export function removedFrom(schema) {
  const questions = schema.questions.filter((q) => q.retired).map((q) => q.name);
  const codes = {};
  for (const question of schema.questions) {
    const gone = (question.options || question.labels || []).filter((o) => o.deprecated).map((o) => o.code);
    if (gone.length) codes[question.name] = gone;
  }
  return { questions, codes };
}

/** `{status: "ready", ...}`, or why there is no form: "none", "forbidden" or "failed". */
async function read(id) {
  const [project, answer] = await Promise.all([
    callApi(new GetProjectDetailsAPI(id)),
    callApi(new GetProjectSchemaAPI(id)),
  ]);
  if (answer.status === 404) return { status: "none" };
  const stored = answer.ok ? GetProjectSchemaAPI.readResult(answer.data) : null;
  if (!project.ok || !stored) return { status: "failed" };
  // the history comes only to those who may change the project
  if (!Array.isArray(answer.data.versions)) return { status: "forbidden" };
  const schema = withoutServerMarks(stored).document;
  const loaded = schemaReducer(emptySchema(), { type: "loadPreset", schema });
  const dataset = project.data.datasets?.[0]?.instance_id;
  return {
    status: "ready",
    title: project.data.title || "",
    archived: Boolean(project.data.is_archived),
    datasetId: dataset ? String(dataset) : null,
    active: answer.data.active,
    versions: answer.data.versions,
    annotated: Boolean(answer.data.has_annotations),
    schema,
    reserved: removedFrom(stored),
    // what the builder sends before anything is changed
    unchanged: JSON.stringify(toSchema(loaded)),
  };
}

/**
 * `[form, reload, retry]`. `form.load` counts what was read, so that the builder starts again from each. `reload()` reads
 * the version in use again and resolves to whether the screen now shows it: a failed reload keeps what is on the
 * screen, and so does one that `wanted()` turns down once the answer is here.
 */
export default function useProjectForm(id) {
  const [form, setForm] = useState({ status: "loading", load: 0 });
  const latest = useRef(0);

  const reload = useCallback(async (wanted) => {
    latest.current += 1;
    const mine = latest.current;
    const next = await read(id);
    if (mine !== latest.current || (wanted && !wanted())) return false;
    // only the first load may end in "could not be loaded": later the form stays
    setForm((before) => {
      if (next.status === "failed" && before.status === "ready") return before;
      return { ...next, load: before.load + 1 };
    });
    return next.status !== "failed";
  }, [id]);

  useEffect(() => {
    setForm({ status: "loading", load: 0 });
    reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  const retry = () => {
    setForm({ status: "loading", load: 0 });
    reload();
  };

  return [form, reload, retry];
}
