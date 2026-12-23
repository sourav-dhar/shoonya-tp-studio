import { useCallback, useEffect, useRef, useState } from "react";
import { GetExportAPI, GetExportOptionsAPI, ListExportsAPI } from "../../../../redux/actions/api/Hub/HubExportAPI";
import callApi from "../AnnotationSchema/callApi";
import { ACTIVE } from "./exportModel";

const FIRST_DELAY = 2000;
const LONGEST_DELAY = 10000;
/** A request with no answer by then is given up: the screen must not wait for it for ever. */
export const PATIENCE = { timeoutMs: 30000 };

/** What to say when an answer is not the one asked for. */
export function messageOf({ status, data }) {
  if ([0, 502, 504].includes(status)) return "The server could not be reached. Check your connection.";
  return data?.message || data?.detail || `The server answered with an error (${status}).`;
}

/** What the form needs. What was read before stays on the screen while it is read again. */
export function useExportOptions(projectId, communityTexts) {
  const [view, setView] = useState({ data: null, error: "", loading: true });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setView((before) => ({ ...before, loading: true }));
    callApi(new GetExportOptionsAPI(projectId, communityTexts), PATIENCE).then((answer) => {
      if (!live) return;
      if (answer.status === 200 && answer.data?.consent) {
        setView({ data: answer.data, error: "", loading: false });
      } else {
        setView((before) => ({ data: before.data, error: messageOf(answer), loading: false }));
      }
    });
    return () => {
      live = false;
    };
  }, [projectId, communityTexts, round]);
  const reload = useCallback(() => setRound((number) => number + 1), []);
  return { ...view, reload };
}

/** The project's exports, newest first. `more` asks for the next ten. */
export function useExportList(projectId) {
  const [view, setView] = useState({ jobs: null, total: 0, page: 0, error: "" });
  const run = useRef(0);

  const read = useCallback(
    async (page) => {
      const mine = ++run.current;
      const answer = await callApi(new ListExportsAPI(projectId, page), PATIENCE);
      if (mine !== run.current) return;
      if (answer.status !== 200 || !answer.data?.results) {
        setView((before) => ({ ...before, jobs: before.jobs || [], error: messageOf(answer) }));
        return;
      }
      const { results, count: total } = answer.data;
      setView((before) => {
        const kept = page > 1 ? before.jobs : [];
        const seen = new Set(kept.map((job) => job.id));
        return { jobs: [...kept, ...results.filter((job) => !seen.has(job.id))], total, page, error: "" };
      });
    },
    [projectId]
  );

  useEffect(() => {
    read(1);
    return () => {
      run.current += 1;
    };
  }, [read]);

  return { ...view, reload: () => read(1), more: () => read(view.page + 1) };
}

/** One export with its report, asked for again every 2 s (backing off to 10 s) while the server works on it. */
export function useExportJob(id) {
  const [view, setView] = useState({ job: null, error: "" });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    let timer;
    const ask = async (delay) => {
      const answer = await callApi(new GetExportAPI(id), PATIENCE);
      if (!live) return;
      const read = answer.status === 200 && answer.data?.state;
      if (read) setView({ job: answer.data, error: "" });
      else setView((before) => ({ ...before, error: messageOf(answer) }));
      // an export that may not be read will not become readable by asking again
      const goOn = read ? ACTIVE.includes(answer.data.state) : ![401, 403, 404].includes(answer.status);
      if (goOn) timer = setTimeout(() => ask(Math.min(delay * 1.5, LONGEST_DELAY)), delay);
    };
    if (id) ask(FIRST_DELAY);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, round]);

  const reload = useCallback(() => setRound((number) => number + 1), []);
  // nothing of the export that was open before is shown under this one
  const job = view.job?.id === id ? view.job : null;
  return { job, error: view.error, reload };
}
