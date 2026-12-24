// Shared helpers for the README SVG generators (see docs/assets/readme/SOURCES.md).
// Everything here is plain string building: no dependencies, no network, no fonts at render time.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..", "..");
export const OUT = path.join(ROOT, "docs", "assets", "readme");

// Colours: src/ui/theme/tokens.js (the design system's single source of truth).
export const C = {
  forest: "#0F4C3A",
  deep: "#0A3629",
  contour: "#2FA37A",
  ochre: "#E6A532",
  vermilion: "#E4572E",
  water: "#BFE3E0",
  paper: "#E9F4F2",
  ink: "#0B1F1A",
  white: "#FFFFFF",
};

export const FONT = 'ui-sans-serif, system-ui, "Segoe UI", Helvetica, Arial, sans-serif';

// Native-script names as outlines (scripts/readme-assets/native-paths.py).
export const NAMES = JSON.parse(fs.readFileSync(path.join(HERE, "native-names.json"), "utf8"));

// The plot silhouettes of the README art, and the contour rings of the app, read from the source so the art stays in step.
const plotSrc = fs.readFileSync(path.join(ROOT, "scripts/readme-assets/plotShapes.js"), "utf8");
export const SHAPES = [...plotSrc.matchAll(/^\s*"(M[^"]+)",?$/gm)].map((m) => m[1]);
const ringSrc = fs.readFileSync(path.join(ROOT, "src/ui/pages/container/Landing/ContourField.jsx"), "utf8");
export const RINGS = [...ringSrc.matchAll(/^\s*"(M[^"]+Z)",?$/gm)].map((m) => m[1]);
if (SHAPES.length !== 14 || RINGS.length !== 10) {
  throw new Error(`expected 14 shapes and 10 rings, found ${SHAPES.length} and ${RINGS.length}`);
}

export const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const n = (v) => Math.round(v * 10) / 10;

/** Live Latin text. */
export function text(str, x, y, { size = 14, weight = 400, fill = C.white, anchor = "start", ls = 0, cls = "", opacity } = {}) {
  const extra = [
    ls ? ` letter-spacing="${ls}"` : "",
    opacity != null ? ` opacity="${opacity}"` : "",
    cls ? ` class="${cls}"` : "",
  ].join("");
  return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${extra}>${esc(str)}</text>`;
}

/** Native-script word as a path: baseline at (x, y), `size` px per em. */
export function native(key, x, y, { size = 28, fill = C.white, anchor = "start", cls = "" } = {}) {
  const w = NAMES[key];
  if (!w) throw new Error("no native name " + key);
  const s = size / 1000;
  const width = w.width * s;
  const x0 = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
  return `<path${cls ? ` class="${cls}"` : ""} transform="translate(${n(x0)} ${n(y)}) scale(${s})" fill="${fill}" d="${w.d}"/>`;
}
export const nativeWidth = (key, size) => (NAMES[key].width * size) / 1000;

/** A land parcel, `size` px square, centred on (cx, cy). */
export function plot(i, cx, cy, size, { fill = "none", fillOpacity = 1, stroke = C.contour, sw = 2.5, dash, cls = "", survey, style = "" } = {}) {
  const s = size / 100;
  const d = SHAPES[i % SHAPES.length];
  const surveyLine = survey
    ? `<path d="${d}" transform="translate(19 19) scale(.62)" fill="none" stroke="${survey.stroke}" stroke-width="1.5" ${survey.dash ? 'stroke-dasharray="4 3"' : ""} opacity="${survey.opacity ?? 0.7}" vector-effect="non-scaling-stroke"/>`
    : "";
  return (
    `<g transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${n(s * 1000) / 1000})">` +
    `<g class="pop ${cls}" style="${style}">` +
    `<path class="fill" d="${d}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-width="${sw}" ${dash ? `stroke-dasharray="${dash}"` : ""} stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
    surveyLine +
    `</g></g>`
  );
}

/** Contour rings, the sheet's relief. Nested svg so the 0..100 rings slice to the sheet like the app does. */
export function contours(w, h, { opacity = 1, stroke = C.contour } = {}) {
  const paths = RINGS.map(
    (d, i) =>
      `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="1" vector-effect="non-scaling-stroke" opacity="${i < 8 ? 0.7 : 0.4}"/>`
  ).join("");
  return `<svg x="0" y="0" width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" opacity="${opacity}">${paths}</svg>`;
}

/** Ticked survey margins: an ochre tick every 72 px, a contour tick every 12 px. */
export function ticks(w, h, { major = C.ochre, minor = C.contour, opacity = 0.7, inset = 0 } = {}) {
  let maj = "";
  let min = "";
  for (let y = inset; y <= h - inset; y += 12) {
    const isMajor = (y - inset) % 72 === 0;
    if (isMajor) {
      maj += `M0 ${y}H18M${w} ${y}H${w - 18}`;
    } else {
      min += `M0 ${y}H8M${w} ${y}H${w - 8}`;
    }
  }
  return `<g opacity="${opacity}" fill="none" stroke-width="1.2"><path d="${min}" stroke="${minor}"/><path d="${maj}" stroke="${major}"/></g>`;
}

export const BASE_CSS = `
  text { font-family: ${FONT}; }
  .pop { transform-box: fill-box; transform-origin: 50% 50%; }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
`;

/** Wrap content in a complete, self-contained SVG document. */
export function svgDoc({ w, h, title, desc, css = "", body, defs = "" }) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-labelledby="t d">\n` +
    `<title id="t">${esc(title)}</title>\n<desc id="d">${esc(desc)}</desc>\n` +
    `<defs>${defs}</defs>\n<style>${BASE_CSS}${css}</style>\n${body}\n</svg>\n`
  );
}

export function write(name, content) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, name);
  fs.writeFileSync(file, content);
  return file;
}

/** Arrow head pointing along +x, drawn at (x, y). */
export const arrowHead = (x, y, fill, size = 7, rot = 0) =>
  `<path d="M${-size} ${-size * 0.8}L0 0L${-size} ${size * 0.8}" transform="translate(${n(x)} ${n(y)}) rotate(${rot})" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
