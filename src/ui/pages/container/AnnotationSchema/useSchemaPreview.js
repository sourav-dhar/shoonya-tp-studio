import { useEffect, useRef, useState } from "react";
import ValidateSchemaAPI from "../../../../redux/actions/api/AnnotationSchema/ValidateSchema";
import callApi from "./callApi";

// The server takes 30 previews a minute from one person: ask when the typing has stopped.
const QUIET_MS = 800;
const RETRY_SECONDS = 10;
const FAILED = "The preview could not be made.";

/** The body of the preview request: the draft, and whose data to show it with (spec B.11). */
export function previewBody(schema, datasetId, sample) {
  const column = (field) => field.source || field.name || "";
  if (sample) {
    const shown = schema.fields.filter((field) => field.type !== "metadata");
    const main = shown.find((field) => field.primary) || shown[0] || schema.fields[0];
    return { schema, sample_fields: { [column(main)]: sample } };
  }
  if (/^[0-9]+$/.test(datasetId || "")) return { schema, dataset_instance_id: Number(datasetId) };
  const examples = schema.fields.map((field) => [column(field), `Example text of the column ${column(field)}.`]);
  return { schema, sample_fields: Object.fromEntries(examples) };
}

/** What the server's answer means: `ready` (with the form), `invalid` (with its problems), `throttled` or `failed`. */
function read(status, data) {
  const listed = Array.isArray(data?.problems) ? data.problems : null;
  if (status === 200 && listed && !listed.length && typeof data.label_config === "string" && data.task_data) {
    return { kind: "ready", config: data.label_config, data: data.task_data };
  }
  if (status === 400 && listed?.length) return { kind: "invalid", problems: listed, more: data.more || 0 };
  if (status === 429) {
    const seconds = Number(/in (\d+) seconds?/.exec(data?.detail || "")?.[1]) || RETRY_SECONDS;
    return { kind: "throttled", seconds };
  }
  return { kind: "failed", message: data?.message || data?.detail || FAILED };
}

/**
 * The server's preview of `body` (null: nothing to ask). `answer` is the last one that arrived, with the `schema` it
 * was about; `current` says that it is about this body. `retry` asks again after a failure.
 */
export default function useSchemaPreview(body) {
  const key = body ? JSON.stringify(body) : null;
  const [answer, setAnswer] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const settled = useRef(null); // the body the server has answered for good

  useEffect(() => {
    if (!key || settled.current === key) return undefined;
    let live = true;
    let again;
    const quiet = setTimeout(async () => {
      const { schema, ...record } = JSON.parse(key);
      const { status, data } = await callApi(new ValidateSchemaAPI(schema, record));
      if (!live) return;
      const result = read(status, data);
      if (result.kind === "throttled") again = setTimeout(() => setAttempt((n) => n + 1), result.seconds * 1000);
      // only while the answer on screen is that body's: a later refusal of another one replaces it
      settled.current = result.kind === "ready" || result.kind === "invalid" ? key : null;
      setAnswer({ ...result, key, schema });
    }, QUIET_MS);
    return () => {
      live = false;
      clearTimeout(quiet);
      clearTimeout(again);
    };
  }, [key, attempt]);

  return {
    answer: key ? answer : null,
    current: Boolean(key) && answer?.key === key,
    retry: () => {
      setAnswer(null);
      setAttempt((n) => n + 1);
    },
  };
}
