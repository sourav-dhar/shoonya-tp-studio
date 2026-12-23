import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BENGALI_END, DURATION } from "./mapView";

// How much of the stage must be on screen for the sequence to run.
const IN_VIEW = 0.35;
// A late frame slows the sequence down a little instead of jumping over part of it.
const LONGEST_STEP = 64;

/**
 * The clock of the map. It plays once when the stage comes into view, stops asking for frames while the stage is out of
 * view or the visitor has paused it, and is never started when motion is reduced (or when the browser cannot tell what
 * is in view): then the last picture is shown, still. `draw(t)` paints one moment.
 */
export default function useMapPlayer(stageRef, draw, reduced) {
  const still = reduced || typeof window.IntersectionObserver === "undefined";
  const [status, setStatus] = useState(still ? "done" : "idle");
  const [inView, setInView] = useState(false);
  const [run, setRun] = useState(0);
  const elapsed = useRef(still ? BENGALI_END : 0);

  useLayoutEffect(() => {
    if (still) {
      elapsed.current = BENGALI_END;
      setStatus("done");
    }
    draw(elapsed.current);
  }, [still, draw]);

  useEffect(() => {
    if (still) return undefined;
    const observer = new window.IntersectionObserver(
      // A browser may report the crossing of a threshold a hair under it.
      ([entry]) => setInView(entry.intersectionRatio >= IN_VIEW - 0.01),
      { threshold: [0, IN_VIEW, 0.6] }
    );
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [still, stageRef]);

  useEffect(() => {
    if (inView) setStatus((current) => (current === "idle" ? "playing" : current));
  }, [inView]);

  useEffect(() => {
    if (status !== "playing" || !inView) return undefined;
    let request;
    let last;
    const tick = (now) => {
      if (last !== undefined)
        elapsed.current = Math.min(DURATION, elapsed.current + Math.min(LONGEST_STEP, now - last));
      last = now;
      draw(elapsed.current);
      if (elapsed.current >= DURATION) setStatus("done");
      else request = window.requestAnimationFrame(tick);
    };
    request = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(request);
  }, [status, inView, run, draw]);

  // A press means the visitor is looking, whatever the observer last said.
  const play = useCallback(() => {
    setInView(true);
    setStatus("playing");
  }, []);
  const pause = useCallback(() => setStatus("paused"), []);
  const replay = useCallback(() => {
    elapsed.current = 0;
    draw(0);
    setRun((n) => n + 1);
    play();
  }, [draw, play]);

  // Jumps to a finished picture and holds it.
  const show = useCallback(
    (t) => {
      elapsed.current = t;
      draw(t);
      setStatus(still || t >= DURATION ? "done" : "paused");
    },
    [still, draw]
  );

  return { status, play, pause, replay, show, moving: !still };
}
