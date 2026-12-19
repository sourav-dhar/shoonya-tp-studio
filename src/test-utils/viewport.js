// A viewport width for Jest. jsdom has no `window.matchMedia`, and `common/Modal.jsx` reads it on every mount, so
// every test that renders the shell calls `setViewportWidth` first. Later calls notify the listeners that exist, so
// `useMediaQuery` follows a resize after the first render. Call `resetViewport()` in `afterEach`.

let original = null; // what window had before the first setViewportWidth: { matchMedia, hadMatchMedia, innerWidth }
let width = 0;
let lists = []; // every media query list handed out: { query, last, change: Set<fn>, legacy: Set<fn>, object }

const PX = /^\(\s*(min|max)-width\s*:\s*([0-9.]+)px\s*\)$/;

const evaluateOne = (condition) => {
  const part = condition.trim();
  if (part === "" || part === "screen" || part === "all") return true;
  const found = PX.exec(part);
  if (!found) return false; // any other feature, or a type such as print
  return found[1] === "min" ? width >= Number(found[2]) : width <= Number(found[2]);
};

// "@media (min-width:600px) and (max-width:899.95px)", "(max-width: 768px)", "screen and (min-width: 600px)"; a
// comma separates alternatives.
const evaluate = (query) =>
  query
    .replace(/^\s*@media\s*/, "")
    .split(",")
    .some((alternative) => alternative.split(/\s+and\s+/).every(evaluateOne));

const makeList = (query) => {
  const entry = { query, last: evaluate(query), change: new Set(), legacy: new Set() };
  entry.object = {
    get matches() {
      return evaluate(query);
    },
    media: query,
    onchange: null,
    addListener: (fn) => entry.legacy.add(fn),
    removeListener: (fn) => entry.legacy.delete(fn),
    addEventListener: (type, fn) => type === "change" && entry.change.add(fn),
    removeEventListener: (type, fn) => type === "change" && entry.change.delete(fn),
    dispatchEvent: () => true,
  };
  lists.push(entry);
  return entry.object;
};

/** Sets `window.innerWidth`, makes `window.matchMedia` answer `min-width` and `max-width` in px, and tells listeners. */
export function setViewportWidth(px) {
  if (original === null) {
    original = {
      hadMatchMedia: Object.prototype.hasOwnProperty.call(window, "matchMedia"),
      matchMedia: window.matchMedia,
      innerWidth: window.innerWidth,
    };
  }
  width = px;
  window.innerWidth = px;
  window.matchMedia = makeList;
  lists.forEach((entry) => {
    const now = evaluate(entry.query);
    if (now === entry.last) return;
    entry.last = now;
    const event = { matches: now, media: entry.query, type: "change", target: entry.object };
    entry.legacy.forEach((fn) => fn(event));
    entry.change.forEach((fn) => fn(event));
  });
  window.dispatchEvent(new Event("resize"));
}

/** Puts back the `matchMedia` and `innerWidth` that existed before the first `setViewportWidth`. */
export function resetViewport() {
  lists = [];
  if (original === null) return;
  if (original.hadMatchMedia) window.matchMedia = original.matchMedia;
  else delete window.matchMedia;
  window.innerWidth = original.innerWidth;
  original = null;
  width = 0;
}
