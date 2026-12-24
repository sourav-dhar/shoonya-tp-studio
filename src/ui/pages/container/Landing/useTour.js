import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

// India rests on screen this long, then the zoom to Tripura takes this long (milliseconds).
const REST_ON_INDIA = 1100;
const ZOOM = 2400;
// A late frame slows the zoom a little instead of jumping over part of it.
const LONGEST_STEP = 64;
// How much of the map must be on screen for the tour to run.
const IN_VIEW = 0.35;

const easeInOut = (v) => (v < 0.5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2);

const afterHold = (groups) => (tour) => {
  if (tour.s + 1 < groups[tour.g].stops.length) return { ...tour, s: tour.s + 1 };
  if (tour.g + 1 < groups.length) return { ...tour, g: tour.g + 1, s: 0 };
  return { ...tour, status: "done" };
};

/**
 * The one clock of the landing page: India, the zoom, then every language of every group in turn. The map, the card,
 * the highlighted name and the tab are all drawn from the `g`, `s` and `arrived` returned here, so they cannot drift
 * apart. It runs only while the map is in view and the browser tab is shown. With reduced motion (or a browser that
 * cannot tell what is in view) nothing moves by itself: the status is "still".
 */
export default function useTour({ groups, stageRef, mapRef, reduced }) {
  const still = reduced || typeof window.IntersectionObserver === "undefined";
  const [tour, setTour] = useState(() => ({
    status: still ? "still" : "playing",
    g: 0,
    s: 0,
    arrived: still,
    // Raised by every press, so that the clock starts again even when nothing else changed.
    turn: 0,
  }));
  const [inView, setInView] = useState(false);
  const [shown, setShown] = useState(() => !document.hidden);
  const elapsed = useRef(-REST_ON_INDIA);
  const running = tour.status === "playing" && inView && shown;

  // Reduced motion may be switched on, or off again, while the page is open.
  useEffect(() => {
    setTour((now) => {
      if (still) return { ...now, status: "still", arrived: true };
      return now.status === "still" ? { ...now, status: "paused" } : now;
    });
  }, [still]);

  useEffect(() => {
    if (still) return undefined;
    const observer = new window.IntersectionObserver(
      // The second test is for a hero taller than the screen, which can never show 35% of itself.
      ([entry]) =>
        setInView(
          entry.intersectionRatio >= IN_VIEW - 0.01 ||
            (entry.intersectionRect?.height || 0) >= IN_VIEW * window.innerHeight
        ),
      { threshold: [0, 0.1, 0.2, IN_VIEW, 0.6] }
    );
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [still, stageRef]);

  useEffect(() => {
    const change = () => setShown(!document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);

  useLayoutEffect(() => {
    if (tour.arrived) mapRef.current.zoom(1);
  }, [tour.arrived, mapRef]);

  useEffect(() => {
    if (!running || tour.arrived) return undefined;
    let request;
    let last;
    const tick = (now) => {
      if (last !== undefined) elapsed.current += Math.min(LONGEST_STEP, now - last);
      last = now;
      const progress = elapsed.current / ZOOM;
      if (progress >= 1) {
        setTour((t) => ({ ...t, arrived: true }));
        return;
      }
      if (progress > 0) mapRef.current.zoom(easeInOut(progress));
      request = window.requestAnimationFrame(tick);
    };
    request = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(request);
  }, [running, tour.arrived, tour.turn, mapRef]);

  useEffect(() => {
    if (!running || !tour.arrived) return undefined;
    const timer = setTimeout(() => setTour(afterHold(groups)), groups[tour.g].hold);
    return () => clearTimeout(timer);
  }, [running, tour.arrived, tour.g, tour.s, tour.turn, groups]);

  // A press means the visitor is looking, whatever the observer last said.
  const press = useCallback((change) => {
    setInView(true);
    setTour((now) => ({ ...now, ...change(now), turn: now.turn + 1 }));
  }, []);

  const pause = useCallback(() => press(() => ({ status: "paused" })), [press]);
  const play = useCallback(() => press(() => ({ status: "playing" })), [press]);
  const replay = useCallback(() => {
    elapsed.current = -REST_ON_INDIA;
    mapRef.current.zoom(0);
    press(() => ({ status: "playing", g: 0, s: 0, arrived: false }));
  }, [press, mapRef]);
  /** The visitor chose a language: go there and stay. */
  const choose = useCallback(
    (g, s) => press(() => ({ status: still ? "still" : "paused", g, s, arrived: true })),
    [press, still]
  );
  /** The visitor chose a tab: show it from its first language and carry on from there. */
  const chooseGroup = useCallback(
    (g) => press(() => ({ status: still ? "still" : "playing", g, s: 0, arrived: true })),
    [press, still]
  );
  /** Stops the clock if it is running, and changes nothing otherwise. */
  const hold = useCallback(
    () => setTour((now) => (now.status === "playing" ? { ...now, status: "paused" } : now)),
    []
  );

  return { ...tour, play, pause, replay, choose, chooseGroup, hold };
}
