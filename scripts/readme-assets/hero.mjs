// Hero banner, dark and light. Plots assemble on a grid, then a path is traced from written Bengali to a dialect.
import { C, text, native, plot, contours, ticks, svgDoc, write, nativeWidth } from "./lib.mjs";

const W = 1280;
const H = 480;

const THEMES = {
  dark: {
    bg: C.deep,
    sheet: C.forest,
    title: C.white,
    title2: C.ochre,
    sub: C.paper,
    eyebrow: C.ochre,
    ref: C.ochre,
    name: C.white,
    nameSub: C.paper,
    tickMajor: C.ochre,
    tickMinor: C.contour,
    contour: C.contour,
    contourOpacity: 1,
    open: { fill: C.water, stroke: C.contour },
    data: { fill: C.vermilion, stroke: C.ochre },
    source: { fill: C.ochre, stroke: C.paper },
    dialect: { stroke: C.paper },
    path: C.ochre,
    survey: C.paper,
  },
  light: {
    bg: C.paper,
    sheet: C.paper,
    title: C.ink,
    title2: C.forest,
    sub: C.forest,
    eyebrow: C.forest,
    ref: C.forest,
    name: C.ink,
    nameSub: C.forest,
    tickMajor: C.forest,
    tickMinor: C.contour,
    contour: C.contour,
    contourOpacity: 0.55,
    open: { fill: C.water, stroke: C.forest },
    data: { fill: C.vermilion, stroke: C.deep },
    source: { fill: C.ochre, stroke: C.ink },
    dialect: { stroke: C.forest },
    path: C.vermilion,
    survey: C.ink,
  },
};

function build(mode) {
  const t = THEMES[mode];
  const cols = [790, 914, 1038, 1162];
  const rows = [140, 310];
  const cells = [
    // [col, row, shape, kind, nativeKey, latin]
    [0, 0, 0, "data", "trp", "Kokborok"],
    [1, 0, 1, "open", "ccp", "Chakma"],
    [2, 0, 2, "open", "bpy", "Bishnupriya"],
    [3, 0, 3, "open", null, "Mog"],
    [0, 1, 4, "open", null, "Mizo"],
    [1, 1, 5, "source", "bn", "Bengali"],
    [2, 1, 8, "dialect", "syl", "Sylheti"],
    [3, 1, 9, "dialect", "oak", "Noakhali"],
  ];

  const letters = ["A", "B", "C", "D"]
    .map((l, i) => text(l, cols[i], 60, { size: 12, weight: 700, fill: t.ref, anchor: "middle", ls: 3, opacity: 0.85 }))
    .join("");
  const nums = ["1", "2"]
    .map((l, i) => text(l, 716, rows[i] + 6, { size: 12, weight: 700, fill: t.ref, anchor: "middle", opacity: 0.85 }))
    .join("");

  // A faint survey grid under the plots.
  let grid = "";
  for (const x of [728, 852, 976, 1100, 1224]) grid += `M${x} 74V412`;
  for (const y of [74, 226, 412]) grid += `M728 ${y}H1224`;
  const gridSvg = `<path d="${grid}" stroke="${t.contour}" stroke-width="1" stroke-dasharray="2 5" opacity="0.45" fill="none"/>`;

  let order = 0;
  const plots = cells
    .map(([c, r, shape, kind, nat, latin]) => {
      const cx = cols[c];
      const cy = rows[r];
      const delay = (0.25 + order * 0.16).toFixed(2);
      order += 1;
      let style = `animation-delay:${delay}s`;
      let opts;
      if (kind === "data") opts = { fill: t.data.fill, stroke: t.data.stroke, survey: { stroke: t.survey, opacity: 0.7 } };
      else if (kind === "open") opts = { fill: t.open.fill, stroke: t.open.stroke, survey: { stroke: t.open.stroke, dash: true, opacity: 0.7 } };
      else if (kind === "source") opts = { fill: t.source.fill, stroke: t.source.stroke, survey: { stroke: C.ink, opacity: 0.6 } };
      else opts = { fill: "none", stroke: t.dialect.stroke, dash: "7 4", sw: 3, survey: { stroke: t.dialect.stroke, dash: true, opacity: 0.5 } };
      const shapeSvg = plot(shape, cx, cy, 72, { ...opts, cls: `appear k-${kind}`, style });
      const label = nat
        ? native(nat, cx, cy + 62, { size: nat === "ccp" ? 31 : 21, fill: t.name, anchor: "middle", cls: "lbl" })
        : "";
      const latinY = cy + 82;
      const latinTxt = text(latin, cx, latinY, { size: 12, weight: 600, fill: t.nameSub, anchor: "middle", cls: "lbl" });
      return `<g>${shapeSvg}<g class="lbl-g" style="animation-delay:${(parseFloat(delay) + 0.35).toFixed(2)}s">${label}${latinTxt}</g></g>`;
    })
    .join("\n");

  // Paths from written Bengali (B2) to two dialects, drawn beneath the labels.
  // Both dialects branch from written Bengali (column B): a short arc to Sylheti, a higher one over it to Noakhali.
  const p1 = `M${cols[1] + 38} ${rows[1] - 8} Q${(cols[1] + cols[2]) / 2} ${rows[1] - 52} ${cols[2] - 38} ${rows[1] - 8}`;
  const p2 = `M${cols[1] + 14} ${rows[1] - 40} Q${(cols[1] + cols[3]) / 2} ${rows[1] - 118} ${cols[3] - 14} ${rows[1] - 40}`;
  const paths =
    `<path class="trace t1" d="${p1}" fill="none" stroke="${t.path}" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 7" pathLength="100"/>` +
    `<path class="trace t2" d="${p2}" fill="none" stroke="${t.path}" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 7" pathLength="100"/>` +
    `<circle class="dot d1" r="5.5" fill="${t.path}" style="offset-path:path('${p1}')"/>` +
    `<circle class="dot d2" r="5.5" fill="${t.path}" style="offset-path:path('${p2}')"/>`;

  const nameRow = [
    { k: "trp", latin: "Kokborok", x: 84 },
    { k: "ccp", latin: "Chakma", x: 84 + nativeWidth("trp", 34) + 40 },
    { k: "bpy", latin: "Bishnupriya", x: 84 + nativeWidth("trp", 34) + nativeWidth("ccp", 46) + 80 },
  ];
  const names = nameRow
    .map((n_) => native(n_.k, n_.x, 420, { size: n_.k === "ccp" ? 46 : 34, fill: t.title2 === C.ochre ? C.ochre : t.title }) + text(n_.latin, n_.x, 442, { size: 12, weight: 600, fill: t.sub, ls: 0.5 }))
    .join("");

  const css = `
    .appear { animation: appear .7s cubic-bezier(.2,.7,.2,1) both; }
    @keyframes appear { from { opacity: 0; transform: translateY(14px) scale(.88); } to { opacity: 1; transform: none; } }
    .lbl-g { animation: fade .6s ease-out both; }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    .k-data .fill { animation: fill 1s ease-out 1.9s both; }
    @keyframes fill { from { fill-opacity: 0; } to { fill-opacity: 1; } }
    .k-source .fill { animation: fill .8s ease-out 2.0s both; }
    .tick-g { animation: fade 1s ease-out .1s both; }
    .trace { stroke-dashoffset: 0; animation: draw 1.4s ease-in-out both; }
    .t1 { animation-delay: 2.5s; }
    .t2 { animation-delay: 3.3s; }
    @keyframes draw { from { stroke-dashoffset: 100; opacity: 0; } 15% { opacity: 1; } to { stroke-dashoffset: 0; opacity: 1; } }
    .dot { offset-distance: 0%; opacity: 0; }
    .d1 { animation: travel 5.2s linear 3.9s infinite; }
    .d2 { animation: travel 5.2s linear 5.2s infinite; }
    @keyframes travel { 0% { offset-distance: 0%; opacity: 0; } 8% { opacity: 1; } 55% { offset-distance: 100%; opacity: 1; } 62%, 100% { offset-distance: 100%; opacity: 0; } }
    .k-dialect .fill { animation: pulse 5.2s ease-in-out 5.5s infinite; }
    @keyframes pulse { 0%, 100% { stroke-opacity: 1; } 50% { stroke-opacity: .45; } }
  `;

  const body = `
<rect width="${W}" height="${H}" rx="20" fill="${t.bg}"/>
${contours(W, H, { opacity: t.contourOpacity, stroke: t.contour })}
<g class="tick-g">${ticks(W, H, { major: t.tickMajor, minor: t.tickMinor, opacity: mode === "dark" ? 0.7 : 0.55 })}</g>
${text("ANNOTATION  ·  DATASETS  ·  LANGUAGES OF TRIPURA", 84, 84, { size: 13, weight: 700, fill: t.eyebrow, ls: 2.6 })}
${text("Shoonya TP", 80, 178, { size: 92, weight: 800, fill: t.title, ls: -3 })}
${text("Studio", 80, 262, { size: 92, weight: 800, fill: t.title2, ls: -3 })}
${text("A self-hosted annotation and dataset", 84, 308, { size: 21, fill: t.sub })}
${text("platform for the languages of Tripura,", 84, 336, { size: 21, fill: t.sub })}
${text("and for Bengali into its dialects.", 84, 364, { size: 21, fill: t.sub })}
${names}
<g class="tick-g">${gridSvg}${letters}${nums}</g>
${plots}
${paths}`;

  return svgDoc({
    w: W,
    h: H,
    title: "Shoonya TP Studio",
    desc: "Banner for Shoonya TP Studio, an annotation and dataset platform for the languages of Tripura. Plots of Kokborok, Chakma, Bishnupriya, Mog and Mizo are drawn on a survey grid, and a dotted path is traced from written Bengali to the Sylheti and Noakhali dialects.",
    css,
    body,
  });
}

for (const mode of ["dark", "light"]) write(`hero-${mode}.svg`, build(mode));
console.log("hero done");
