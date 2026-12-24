import { forwardRef, useId, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { Box } from "@mui/material";
import tokens from "../../../theme/tokens";
import { INDIA_BOUNDS, INDIA_PATH, PROJECTION, TRIPURA_BOUNDS, TRIPURA_PATH } from "./mapPaths";
import { TOWNS, degrees, project } from "./mapView";

const { color } = tokens;
// How long the pointer takes to glide from one place to the next.
const GLIDE = 550;

// Bounds fitted into a box of the stage, all in stage pixels: screen = s * map + (x, y).
const fit = ([x0, y0, x1, y1], box) => {
  const s = Math.max(0.0001, Math.min(box.w / (x1 - x0), box.h / (y1 - y0)));
  return { s, x: box.x + box.w / 2 - (s * (x0 + x1)) / 2, y: box.y + box.h / 2 - (s * (y0 + y1)) / 2 };
};
const clamp = (v) => Math.min(1, Math.max(0, v));

const stageSx = {
  // The map only: an icon of a control standing on the stage keeps its own size.
  "& > svg": { display: "block", position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "hidden" },
  "& [data-glow]": { opacity: 0, transition: "opacity 0.7s cubic-bezier(0.16, 1, 0.3, 1)" },
  '& [data-glow][data-lit="seen"]': { opacity: 0.4 },
  '& [data-glow][data-lit="on"]': { opacity: 1 },
  "& [data-town] text": {
    fontFamily: tokens.font.body,
    fontWeight: 500,
    // In rem, so that it grows with the visitor's text size, as far as the map has room.
    fontSize: "min(0.78rem, 3.6vw)",
    paintOrder: "stroke",
    strokeWidth: 3,
    strokeLinejoin: "round",
  },
  "& [data-fade]": { transition: "opacity 0.4s" },
  "@media (prefers-reduced-motion: reduce)": { "& *": { transition: "none !important" } },
};

/**
 * India, then Tripura up close, with the place of one language lit and a line from it to the card. React draws the
 * parts and lights them; positions, which change every frame of the zoom, are written straight onto the elements
 * through `zoom(progress)` (0 is India, 1 is Tripura).
 *
 * The parent calls `layout()` once everything around the map is in the page, and again when the arrangement changes.
 * `measure(width, height)` says in which boxes of the stage India and Tripura must fit; `leader()` where on the stage
 * the line ends, and whether it runs sideways or downwards. Both are asked again whenever the stage, or an element in
 * `watch`, changes size.
 */
const LanguageMap = forwardRef(function LanguageMap(
  { stageRef, groups, group, stop, measure, leader, watch, reduced, children, sx, ...props },
  ref
) {
  const id = useId().replace(/:/g, "");
  const svg = useRef(null);
  const parts = useRef({});
  const keep = (name) => (node) => {
    parts.current[name] = node;
  };
  const state = useRef({ progress: 0, from: null, to: null, view: null, pin: null, frame: 0 });
  // The functions below are called from the clock and from observers, so they read the current props from here.
  const latest = useRef(null);
  latest.current = { stop, measure, leader, reduced };

  const api = useRef(null);
  if (!api.current) {
    const point = (place) => {
      const [x, y] = project(place);
      const { view } = state.current;
      return [x * view.s + view.x, y * view.s + view.y];
    };

    // A town's name steps aside while the pin sits on it.
    const clearTowns = () => {
      const { stop: at } = latest.current;
      const pin = at?.at && state.current.view && point(at.at);
      svg.current.querySelectorAll("[data-town]").forEach((town, i) => {
        const [x, y] = point(TOWNS[i].at);
        const middle = x + (TOWNS[i].end ? -1 : 1) * 32;
        town.lastChild.style.opacity = pin && Math.abs(pin[0] - middle) < 34 && Math.abs(pin[1] - y) < 13 ? 0 : 1;
      });
    };

    const lead = (move) => {
      const { line, pin } = parts.current;
      const { stop: at, leader: end, reduced: still } = latest.current;
      const on = Boolean(at?.at) && state.current.progress === 1;
      window.cancelAnimationFrame(state.current.frame);
      line.style.opacity = on ? 1 : 0;
      pin.style.opacity = on ? 1 : 0;
      if (!on) return;
      const [x, y] = point(at.at);
      const [ex, ey, sideways] = end();
      const from = state.current.pin || [x, y];
      const start = window.performance.now();
      const draw = (t) => {
        const k = !move || still ? 1 : 1 - (1 - clamp((t - start) / GLIDE)) ** 4;
        const p = [from[0] + (x - from[0]) * k, from[1] + (y - from[1]) * k];
        state.current.pin = p;
        pin.setAttribute("cx", p[0]);
        pin.setAttribute("cy", p[1]);
        line.setAttribute("d", sideways ? `M${p} L${ex - 28} ${ey} H${ex}` : `M${p} L${ex} ${ey - 22} V${ey}`);
        if (k < 1) state.current.frame = window.requestAnimationFrame(draw);
      };
      draw(start);
    };

    const zoom = (progress) => {
      state.current.progress = progress;
      svg.current.setAttribute("data-view", progress <= 0 ? "india" : progress >= 1 ? "tripura" : "zooming");
      const { from, to } = state.current;
      if (!from) return;
      // The scale grows by equal ratios about one fixed point, so nothing drifts.
      const s = from.s * (to.s / from.s) ** progress;
      const k = to.s === from.s ? progress : (s - from.s) / (to.s - from.s);
      const view = { s, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      state.current.view = view;
      const { camera, india, mark, outline, far, near, ring, farName } = parts.current;
      camera.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${s})`);
      mark.style.opacity = 1 - clamp((progress - 0.3) / 0.4);
      outline.style.opacity = clamp((progress - 0.3) / 0.4);
      far.style.opacity = progress > 0.12 ? 0 : 1;
      near.style.opacity = progress > 0.92 ? 1 : 0;
      // Up close the edge of the rest of India steps back, so that it does not run through the words.
      india.style.strokeOpacity = 1 - 0.7 * progress;
      const [mx, my] = point([PROJECTION.lon0, PROJECTION.lat0]);
      ring.setAttribute("cx", mx);
      ring.setAttribute("cy", my);
      farName.setAttribute("x", mx);
      farName.setAttribute("y", my - 32);
      svg.current.querySelectorAll("[data-town]").forEach((town, i) => {
        town.setAttribute("transform", `translate(${point(TOWNS[i].at)})`);
      });
      clearTowns();
      lead(false);
    };

    const layout = () => {
      const host = stageRef.current;
      const [w, h] = [host.clientWidth, host.clientHeight];
      if (!w || !h) return;
      svg.current.setAttribute("viewBox", `0 0 ${w} ${h}`);
      const boxes = latest.current.measure(w, h);
      state.current.from = fit(INDIA_BOUNDS, boxes.india);
      state.current.to = fit(TRIPURA_BOUNDS, boxes.tripura);
      zoom(state.current.progress);
    };

    api.current = { zoom, layout, lead, clearTowns };
  }

  useImperativeHandle(ref, () => ({ zoom: api.current.zoom, layout: api.current.layout }), []);

  // The first layout is asked for by the parent: what `measure` and `leader` read is not all in place before that.
  useLayoutEffect(() => {
    const frames = state.current;
    if (typeof window.ResizeObserver === "undefined") return undefined;
    const observer = new window.ResizeObserver(() => api.current.layout());
    [stageRef, ...watch].forEach((each) => each.current && observer.observe(each.current));
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frames.frame);
    };
    // The refs are the same objects for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (!state.current.view) return;
    api.current.clearTowns();
    api.current.lead(true);
  }, [stop]);

  const upTo = group && stop ? group.stops.indexOf(stop) : -1;
  const litAs = (of, i) => {
    if (upTo < 0 || of !== group) return undefined;
    if (i === upTo) return "on";
    return of.keepPassed && i < upTo ? "seen" : undefined;
  };
  const stops = groups.flatMap((of) => of.stops.map((each, i) => ({ ...each, lit: litAs(of, i) })));
  const fixed = { vectorEffect: "non-scaling-stroke" };

  return (
    <Box ref={stageRef} sx={[stageSx, ...[].concat(sx)]} {...props}>
      <svg
        ref={svg}
        role="img"
        aria-label="Map of India, then Tripura up close, showing roughly where each language is mostly heard. The card beside it says the same in words."
        data-stop={stop?.code}
      >
        <defs>
          <clipPath id={`${id}-tripura`}>
            <path d={TRIPURA_PATH} />
          </clipPath>
          {stops
            .filter((each) => each.glows.length)
            .map((each) => (
              <radialGradient key={each.code} id={`${id}-${each.code}`}>
                <stop offset="0" stopColor={color[each.tone]} stopOpacity="0.95" />
                <stop offset="0.5" stopColor={color[each.tone]} stopOpacity="0.62" />
                <stop offset="1" stopColor={color[each.tone]} stopOpacity="0" />
              </radialGradient>
            ))}
        </defs>

        <g ref={keep("camera")} strokeLinejoin="round">
          <path ref={keep("india")} d={INDIA_PATH} fill={color.forest} stroke={color.contour} strokeWidth="1.25" {...fixed} />
          <path d={TRIPURA_PATH} fill={color.forestLift} />
          <g clipPath={`url(#${id}-tripura)`}>
            {stops.map((each) => [
              each.whole && (
                <path key={each.code} data-glow={each.code} data-lit={each.lit} d={TRIPURA_PATH} fill={color[each.tone]} />
              ),
              ...each.glows.map(({ at, r }) => {
                const [cx, cy] = project(at);
                return (
                  <circle
                    key={`${each.code} ${at}`}
                    data-glow={each.code}
                    data-lit={each.lit}
                    cx={cx}
                    cy={cy}
                    r={degrees(r * 1.15)}
                    fill={`url(#${id}-${each.code})`}
                  />
                );
              }),
            ])}
          </g>
          {/* An influence, not a place where it is the main speech: a dashed ring. */}
          {stops
            .filter((each) => each.influence)
            .flatMap((each) =>
              each.glows.map(({ at, r }) => {
                const [cx, cy] = project(at);
                return (
                  <circle
                    key={`ring ${at}`}
                    data-glow={each.code}
                    data-lit={each.lit}
                    cx={cx}
                    cy={cy}
                    r={degrees(r * 0.8)}
                    fill="none"
                    stroke={color[each.tone]}
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                    {...fixed}
                  />
                );
              })
            )}
          <path ref={keep("outline")} d={TRIPURA_PATH} fill="none" stroke={color.paper} strokeWidth="2" {...fixed} />
          <path ref={keep("mark")} d={TRIPURA_PATH} fill={color.ochre} stroke={color.ochre} strokeWidth="2" {...fixed} />
        </g>

        <g ref={keep("far")} data-fade="">
          <circle ref={keep("ring")} r="20" fill="none" stroke={color.ochre} strokeWidth="2" />
          <Box
            component="text"
            ref={keep("farName")}
            fill={color.white}
            textAnchor="middle"
            sx={{ fontFamily: tokens.font.display, fontWeight: 700, fontSize: "min(1.125rem, 5vw)" }}
          >
            Tripura
          </Box>
        </g>
        <g ref={keep("near")} data-fade="">
          {TOWNS.map((town) => (
            <g key={town.name} data-town="">
              <circle r="3" fill={color.white} stroke={color.forestDeep} strokeWidth="1.5" />
              <text
                fill={color.white}
                stroke={color.forestDeep}
                x={town.end ? -9 : 9}
                y="4"
                textAnchor={town.end ? "end" : "start"}
              >
                {town.name}
              </text>
            </g>
          ))}
        </g>
        <path ref={keep("line")} fill="none" stroke={color.paper} strokeWidth="1.5" opacity="1" />
        <circle ref={keep("pin")} r="6" fill={color.paper} stroke={color.forestDeep} strokeWidth="2" />
      </svg>
      {children}
    </Box>
  );
});

export default LanguageMap;
