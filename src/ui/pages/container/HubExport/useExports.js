import { useCallback, useEffect, useRef, useState } from "react";
import { GetExportAPI, GetExportOptionsAPI, ListExportsAPI } from "../../../../redux/actions/api/Hub/HubExportAPI";
import callApi from "../AnnotationSchema/callApi";
import { isWorking } from "./exportModel";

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
  const [view, setView] = useState({ data: null, error: "", loading: true, community: false });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setView((before) => ({ ...before, loading: true }));
    callApi(new GetExportOptionsAPI(projectId, communityTexts), PATIENCE).then((answer) => {
      if (!live) return;
      if (answer.status === 200 && answer.data?.consent) {
        // `community`: the tick these licences answer, which is not the one on the screen after a failed read
        setView({ data: answer.data, error: "", loading: false, community: communityTexts });
      } else {
        setView((before) => ({ ...before, error: messageOf(answer), loading: false }));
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

  /** What was read of one export on its own goes onto its line. */
  const note = useCallback((known) => {
    setView((before) =>
      before.jobs ? { ...before, jobs: before.jobs.map((job) => (job.id === known.id ? known : job)) } : before
    );
  }, []);

  // only the open export is watched closely: the others' lines are read again while the server works on them
  const unfinished = Boolean(view.jobs?.some(isWorking));
  useEffect(() => {
    if (!unfinished) return undefined;
    let live = true;
    let timer;
    const again = () => {
      timer = setTimeout(async () => {
        const answer = await callApi(new ListExportsAPI(projectId, 1), PATIENCE);
        if (!live) return;
        const fresh = new Map((answer.data?.results || []).map((job) => [job.id, job]));
        setView((before) => ({ ...before, jobs: before.jobs.map((job) => fresh.get(job.id) || job) }));
        again();
      }, LONGEST_DELAY);
    };
    again();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [unfinished, projectId]);

  return { ...view, note, reload: () => read(1), more: () => read(view.page + 1) };
}

/**
 * One export with its report, asked for again every 2 s (backing off to 10 s) while the server works on it, a waiting
 * publication included.
 */
export function useExportJob(id) {
  const [view, setView] = useState({ id: null, job: null, error: "" });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    let timer;
    const ask = async (delay) => {
      const answer = await callApi(new GetExportAPI(id), PATIENCE);
      if (!live) return;
      const read = answer.status === 200 && answer.data?.state;
      if (read) setView({ id, job: answer.data, error: "" });
      else setView((before) => ({ id, job: before.job, error: messageOf(answer) }));
      // an export that may not be read will not become readable by asking again
      const goOn = read ? isWorking(answer.data) : ![401, 403, 404].includes(answer.status);
      if (goOn) timer = setTimeout(() => ask(Math.min(delay * 1.5, LONGEST_DELAY)), delay);
    };
    if (id) ask(FIRST_DELAY);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, round]);

  const reload = useCallback(() => setRound((number) => number + 1), []);
  /** The export as a push or a publication answered it: shown at once, and asked about again. */
  const take = useCallback((known) => {
    setView({ id: known.id, job: known, error: "" });
    setRound((number) => number + 1);
  }, []);
  // nothing of the export that was open before is shown under this one
  const job = view.job?.id === id ? view.job : null;
  return { job, error: view.id === id ? view.error : "", reload, take };
}
