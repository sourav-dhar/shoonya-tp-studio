import { useCallback, useEffect, useRef, useState } from "react";
import CancelHubJobAPI from "../../../../redux/actions/api/Hub/CancelHubJob";
import CreateHubJobAPI from "../../../../redux/actions/api/Hub/CreateHubJob";
import GetHubJobAPI from "../../../../redux/actions/api/Hub/GetHubJob";
import callApi from "../AnnotationSchema/callApi";

const FIRST_DELAY = 2000;
const LONGEST_DELAY = 10000;
/** After this long without an end, the person is told that waiting longer is a choice. */
const SLOW_AFTER = 60000;
/** A request with no answer by then is given up: the screen must not wait for it for ever. */
const PATIENCE = { timeoutMs: 30000 };
const ENDED = ["done", "failed", "cancelled"];
/** hub-io may still be working on a job in these states. */
export const ACTIVE = ["queued", "running", "cancel_requested"];
const IDLE = { phase: "idle", job: null };

/** No answer, or a gateway's instead of the server's: what was asked for may have been done. */
export const UNANSWERED = [0, 502, 504];

const NOT_ON = {
  title: "Import from Hugging Face is not switched on",
  message:
    "This server has it off, or its import service cannot be reached. Nothing was started. " +
    "Ask the administrator, or try again later.",
};

function refusalOf({ status, data }) {
  if (status === 503) return NOT_ON;
  if (UNANSWERED.includes(status)) {
    return { message: "The server could not be reached. Check your connection and try again." };
  }
  const message = data?.message || data?.detail || "The server refused the request.";
  // the daily limit of rows says when it lifts
  const retry = status === 429 && data?.retry_at ? new Date(data.retry_at) : null;
  if (retry && !Number.isNaN(retry.getTime())) {
    return { message: `${message} It can start again after ${retry.toLocaleString("en-GB")}.` };
  }
  return { message };
}

/** The job as the server said it, unless what is on the screen is already further. */
function next(view, job) {
  const before = view.job?.state;
  if (ENDED.includes(before)) return view;
  const late = before === "cancel_requested" && !ENDED.includes(job.state);
  const state = late ? before : job.state;
  return {
    ...view,
    phase: ENDED.includes(state) ? state : "active",
    job: { ...job, state },
    unreachable: false,
  };
}

/**
 * One job at a time: start it (or take up one that is already there: `follow`), ask for its state every 2 s (backing
 * off to 10 s) until it ends, cancel it.
 * `phase` is idle, sending, active, done, failed, cancelled, refused (no job was made) or lost (it cannot be read).
 * `busy` is true while the person has something to wait for: not after a cancellation was asked for, so that a job
 * the server never answers again does not hold the screen.
 */
export default function useHubJob() {
  const [view, setView] = useState(IDLE);
  const run = useRef(0); // only answers of the latest run are used
  const timer = useRef(null);
  const sending = useRef(false);
  const watching = useRef(false); // a job is being made or watched

  const stop = useCallback(() => {
    run.current += 1;
    sending.current = false;
    watching.current = false;
    clearTimeout(timer.current);
  }, []);
  useEffect(() => stop, [stop]);

  const reset = useCallback(() => {
    stop();
    setView(IDLE);
  }, [stop]);

  const ask = (mine, id, delay, waited) => {
    timer.current = setTimeout(async () => {
      const { status, data } = await callApi(new GetHubJobAPI(id), PATIENCE);
      if (mine !== run.current) return;
      const since = waited + delay;
      const slow = since >= SLOW_AFTER;
      const later = Math.min(delay * 1.5, LONGEST_DELAY);
      if (status === 401) return; // the session ends (utils/sessionExpiry)
      if (status === 403 || status === 404) {
        setView({ phase: "lost", job: null });
        return;
      }
      if (status === 200 && data?.state) {
        setView((view) => ({ ...next(view, data), slow }));
        if (!ENDED.includes(data.state)) ask(mine, id, later, since);
        return;
      }
      setView((view) => ({ ...view, unreachable: true, slow }));
      ask(mine, id, later, since);
    }, delay);
  };

  const start = async (body) => {
    if (sending.current) return;
    stop();
    const mine = run.current;
    sending.current = true;
    watching.current = true;
    setView({ phase: "sending", job: null });
    const answer = await callApi(new CreateHubJobAPI(body), PATIENCE);
    if (mine !== run.current) return;
    sending.current = false;
    if (answer.status !== 201 || !answer.data?.id) {
      watching.current = false;
      setView({ phase: "refused", job: null, refusal: refusalOf(answer) });
      return answer;
    }
    setView(next(IDLE, answer.data));
    if (!ENDED.includes(answer.data.state)) ask(mine, answer.data.id, FIRST_DELAY, 0);
    return answer;
  };

  /**
   * Show a job the server already has and ask about it, unless another is on the screen's way. `note` is why it is
   * shown instead of what was asked for; it stays beside the job.
   */
  const follow = (job, note) => {
    if (watching.current) return;
    stop();
    watching.current = true;
    setView({ ...next(IDLE, job), note });
    ask(run.current, job.id, FIRST_DELAY, 0);
  };

  const cancel = async () => {
    const id = view.job?.id;
    if (!id) return;
    const mine = run.current;
    setView((view) => ({ ...view, cancelError: "" }));
    const { status, data } = await callApi(new CancelHubJobAPI(id), PATIENCE);
    if (mine !== run.current) return;
    if (status === 200 && data?.state) {
      if (ENDED.includes(data.state)) clearTimeout(timer.current);
      setView((view) => next(view, data));
      return;
    }
    // 409: it ended meanwhile, and the next question says how
    if (status !== 409) {
      setView((view) => ({ ...view, cancelError: data?.message || "The job could not be cancelled. Try again later." }));
    }
  };

  const busy = view.phase === "sending" || (view.phase === "active" && view.job.state !== "cancel_requested");
  return { ...view, busy, start, follow, cancel, reset };
}
