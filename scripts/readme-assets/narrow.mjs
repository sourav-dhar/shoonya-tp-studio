// Narrow (phone) variants of the key infographics: stacked, 440 units wide, type 14 to 26 units so that it stays
// legible when GitHub scales the image to a 360 px screen. Used through <picture><source media="(max-width: 600px)">.
import { C, text, native, plot, contours, ticks, svgDoc, write, arrowHead } from "./lib.mjs";

const W = 440;
const sheet = (h, body) =>
  `<rect width="${W}" height="${h}" rx="20" fill="${C.forest}"/>${contours(W, h, { opacity: 0.55 })}${ticks(W, h, { opacity: 0.6 })}${body}`;
const rect = (x, y, w, h, { fill = "none", stroke, sw = 1.5, rx = 4, dash, cls = "", style = "" } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${sw}"` : ""}${dash ? ` stroke-dasharray="${dash}"` : ""}${cls ? ` class="${cls}"` : ""}${style ? ` style="${style}"` : ""}/>`;
const head = (l1, l2, sub1, sub2) =>
  text(l1, 32, 58, { size: 26, weight: 800, fill: C.white, ls: -0.6 }) +
  (l2 ? text(l2, 32, 88, { size: 26, weight: 800, fill: C.white, ls: -0.6 }) : "") +
  text(sub1, 32, l2 ? 116 : 90, { size: 15, fill: C.paper }) +
  (sub2 ? text(sub2, 32, l2 ? 136 : 110, { size: 15, fill: C.paper }) : "");

// ---------------------------------------------------------------------------------------------------------
function pipeline() {
  const stations = [
    { n: "01", name: "Collect", l: ["Import a dataset or", "open a collection project"], who: "Owner / manager", shape: 0 },
    { n: "02", name: "Translate & edit", l: ["Annotators work the task", "in the embedded editor"], who: "Annotator", shape: 1 },
    { n: "03", name: "Review", l: ["Reviewers check and", "correct the annotators' work"], who: "Reviewer", shape: 2 },
    { n: "04", name: "Super-check", l: ["A final check on", "reviewed work"], who: "Super Checker", shape: 5 },
    { n: "05", name: "Export", l: ["Download the project", "as CSV, TSV or JSON"], who: "Owner / manager", shape: 4 },
  ];
  const y0 = 220;
  const step = 134;
  const cycle = 10;
  const x = 76;
  const yEnd = y0 + step * 4 + 40;
  const body = [head("From source text", "to a clean dataset", "Five stations, top to bottom.", "Every hand-off is a role in the app.")];
  body.push(`<path d="M${x} ${y0 - 60}V${yEnd}" stroke="${C.contour}" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/>`);
  stations.forEach((s, i) => {
    const cy = y0 + i * step;
    const pass = (((cy - (y0 - 60)) / (yEnd - (y0 - 60))) * 8).toFixed(2);
    body.push(plot(s.shape, x, cy, 84, { fill: C.deep, stroke: C.contour, cls: "station", style: `animation-delay:${(pass - 0.5).toFixed(2)}s`, survey: { stroke: C.paper, dash: true, opacity: 0.5 } }));
    body.push(text(s.n, 150, cy - 34, { size: 13, weight: 800, fill: C.ochre, ls: 3 }));
    body.push(text(s.name, 150, cy - 12, { size: 20, weight: 700, fill: C.white }));
    body.push(text(s.l[0], 150, cy + 10, { size: 15, fill: C.paper }));
    body.push(text(s.l[1], 150, cy + 29, { size: 15, fill: C.paper }));
    body.push(rect(150, cy + 40, 170, 28, { fill: C.deep, stroke: C.paper, sw: 1.2 }));
    body.push(text(s.who, 235, cy + 59, { size: 14, weight: 600, fill: C.white, anchor: "middle" }));
  });
  body.push(`<circle class="pulse" r="7" fill="${C.ochre}" stroke="${C.ink}" stroke-width="1.5" style="offset-path:path('M${x} ${y0 - 60}V${yEnd}')"/>`);
  const by = yEnd + 40;
  body.push(rect(24, by, 392, 128, { fill: C.deep, stroke: C.contour, sw: 1, rx: 4 }));
  body.push(text("PROJECT STAGES IN THE APP", 40, by + 28, { size: 12, weight: 700, fill: C.ochre, ls: 1.6 }));
  body.push(text("Annotation → Review → Supercheck", 40, by + 52, { size: 16, weight: 600, fill: C.white }));
  body.push(text("ROLES", 40, by + 80, { size: 12, weight: 700, fill: C.ochre, ls: 1.6 }));
  body.push(text("Annotator, Reviewer, Super Checker,", 40, by + 100, { size: 14, fill: C.paper }));
  body.push(text("Workspace Manager, Organization Owner, Admin", 40, by + 118, { size: 14, fill: C.paper }));
  const H = by + 128 + 28;
  const css = `
    .station .fill { animation: lit ${cycle}s linear infinite; animation-delay: inherit; }
    .station { animation-delay: inherit; }
    @keyframes lit { 0% { fill: ${C.deep}; } 4% { fill: ${C.ochre}; } 13% { fill: ${C.ochre}; } 22%, 100% { fill: ${C.deep}; } }
    .pulse { offset-distance: 0%; animation: run ${cycle}s linear infinite; }
    @keyframes run { 0% { offset-distance: 0%; opacity: 0; } 2% { opacity: 1; } 80% { offset-distance: 100%; opacity: 1; } 84%, 100% { offset-distance: 100%; opacity: 0; } }`;
  return svgDoc({ w: W, h: H, title: "Annotation pipeline (narrow)", desc: "Five stations from top to bottom: collect, translate and edit, review, super-check, export, each with the role that works it. A pulse travels down the line and lights each station.", css, body: sheet(H, body.join("\n")) });
}

// ---------------------------------------------------------------------------------------------------------
function languages() {
  const tripura = [
    ["trp", "Kokborok", "data"], ["ccp", "Chakma"], [null, "Mog"], [null, "Mizo"], [null, "Garo"], ["bpy", "Bishnupriya"], [null, "Halam"],
    [null, "Reang"], [null, "Jamatia"], [null, "Noatia"], [null, "Darlong"], [null, "Kuki"], [null, "Orang"], [null, "Uchai"],
  ];
  const dialects = [["khas", "Khas Bangla"], ["syl", "Sylheti"], ["oak", "Noakhali"], ["ctg", "Chittagonian"], ["cumilla", "Cumilla"], ["mymensingh", "Mymensingh"], ["dhakaiya", "Dhakaiya"]];
  const body = [head("The sheet: languages", "of Tripura", "Fourteen plots on the landing page,", "plus the Bengali dialects.")];
  const cx = [78, 220, 362];
  ["A", "B", "C"].forEach((l, i) => body.push(text(l, cx[i], 168, { size: 13, weight: 700, fill: C.ochre, anchor: "middle", ls: 3, opacity: 0.9 })));
  tripura.forEach(([nat, name, kind], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = cx[col], y = 218 + row * 128;
    if (col === 0) body.push(text(String(row + 1), 24, y + 4, { size: 13, weight: 700, fill: C.ochre, anchor: "middle", opacity: 0.9 }));
    const o = kind === "data" ? { fill: C.vermilion, stroke: C.ochre, survey: { stroke: C.paper, opacity: 0.7 } } : { fill: C.water, stroke: C.contour, survey: { stroke: C.contour, dash: true, opacity: 0.8 } };
    body.push(plot(i, x, y, 66, { ...o, cls: "ap", style: `animation-delay:${(0.1 + i * 0.08).toFixed(2)}s` }));
    if (nat) body.push(native(nat, x, y + 68, { size: nat === "ccp" ? 32 : 24, fill: C.white, anchor: "middle" }));
    body.push(text(name, x, y + 88, { size: 14, weight: 600, fill: C.paper, anchor: "middle" }));
  });
  const ds = 218 + 4 * 128 + 100; // dialect section top
  body.push(text("WRITTEN BENGALI → DIALECTS", 32, ds, { size: 13, weight: 700, fill: C.ochre, ls: 1.8 }));
  const sy = ds + 56;
  body.push(plot(5, 92, sy, 72, { fill: C.ochre, stroke: C.paper, survey: { stroke: C.ink, opacity: 0.6 }, cls: "ap" }));
  body.push(native("bn", 148, sy + 6, { size: 34, fill: C.white }));
  body.push(text("Written Bengali", 148, sy + 30, { size: 14, weight: 600, fill: C.paper }));
  const rowY = (i) => sy + 78 + i * 76;
  const spine = `M36 ${sy} V${rowY(6)}`;
  body.push(`<path d="${spine}" fill="none" stroke="${C.ochre}" stroke-width="2.5" stroke-dasharray="2 7" stroke-linecap="round"/>`);
  body.push(`<path d="M36 ${sy}H56" stroke="${C.ochre}" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round"/>`);
  dialects.forEach(([k, name], i) => {
    const y = rowY(i);
    body.push(`<path d="M36 ${y}H62" stroke="${C.ochre}" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round"/>`);
    body.push(arrowHead(66, y, C.ochre, 6));
    body.push(plot([8, 9, 10, 11, 12, 13, 3][i], 106, y, 56, { fill: "none", stroke: C.paper, dash: "7 4", sw: 2.5, cls: "ap sw-dia", style: `--i:${i};animation-delay:${(1 + i * 0.1).toFixed(2)}s`, survey: { stroke: C.paper, dash: true, opacity: 0.45 } }));
    body.push(native(k, 150, y + 4, { size: 26, fill: C.white }));
    body.push(text(name, 150, y + 26, { size: 14, weight: 600, fill: C.paper }));
  });
  body.push(`<circle class="rdot" r="5.5" fill="${C.ochre}" style="offset-path:path('${spine}')"/>`);
  const ly = rowY(6) + 52;
  body.push(rect(32, ly - 12, 16, 16, { fill: C.vermilion, stroke: C.ochre, sw: 1.5, rx: 3 }));
  body.push(text("Has datasets", 58, ly + 1, { size: 14, fill: C.paper }));
  body.push(rect(32, ly + 14, 16, 16, { fill: C.water, stroke: C.contour, sw: 1.5, rx: 3 }));
  body.push(text("Open: waiting for its first annotators", 58, ly + 27, { size: 14, fill: C.paper }));
  body.push(rect(32, ly + 40, 16, 16, { fill: "none", stroke: C.paper, sw: 1.5, rx: 3, dash: "4 2.5" }));
  body.push(text("Dialect: a language option, datasets planned", 58, ly + 53, { size: 14, fill: C.paper }));
  const H = ly + 90;
  const css = `
    .ap { animation: appear .7s cubic-bezier(.2,.7,.2,1) both; }
    @keyframes appear { from { opacity: 0; transform: translateY(12px) scale(.9); } to { opacity: 1; transform: none; } }
    .sw-dia .fill { animation: glowX 12s ease-in-out infinite; animation-delay: calc(var(--i) * .5s + 5s); }
    @keyframes glowX { 0%, 10%, 100% { stroke: ${C.paper}; } 4% { stroke: ${C.ochre}; } }
    .rdot { offset-distance: 0%; animation: rail 6s linear 1.6s infinite; opacity: 0; }
    @keyframes rail { 0% { offset-distance: 0%; opacity: 0; } 5% { opacity: 1; } 90% { offset-distance: 100%; opacity: 1; } 96%, 100% { offset-distance: 100%; opacity: 0; } }`;
  return svgDoc({ w: W, h: H, title: "Languages of Tripura and Bengali dialects (narrow)", desc: "Fourteen plots for the languages of Tripura in a three-column grid, Kokborok filled vermilion because it has datasets, the others pale because they are open; Kokborok, Chakma and Bishnupriya in their own scripts. Below, written Bengali connected to seven dialects: Khas Bangla, Sylheti, Noakhali, Chittagonian, Cumilla, Mymensingh and Dhakaiya.", css, body: sheet(H, body.join("\n")) });
}

// ---------------------------------------------------------------------------------------------------------
function architecture() {
  const body = [head("What runs where", "", "Only what this repository can show.", "")];
  body.push(rect(20, 130, 400, 620, { fill: C.deep, stroke: C.paper, sw: 1.5, rx: 10 }));
  body.push(text("BROWSER", 38, 160, { size: 13, weight: 800, fill: C.ochre, ls: 2.2 }));
  body.push(text("a static build: plain files", 136, 160, { size: 13, fill: C.paper }));
  const chips = [
    ["React 18 + MUI 5 + Redux", "thunk middleware, redux-persist"],
    ["React Router 6, HashRouter", "routes look like /#/projects"],
    ["Language Atlas pages", "landing, login, sign-up, reset"],
    ["App interior", "projects, workspaces, datasets, admin"],
    ["Label Studio front-end", "vendored build for task screens"],
    ["Request guards", "privacyGuard, sessionExpiry"],
  ];
  chips.forEach(([a, b], i) => {
    const y = 178 + i * 72;
    body.push(rect(36, y, 368, 62, { fill: C.forest, stroke: C.contour, sw: 1.5, rx: 6, cls: "chip", style: `animation-delay:${(0.1 + i * 0.1).toFixed(2)}s` }));
    body.push(text(a, 50, y + 26, { size: 16, weight: 700, fill: C.white }));
    body.push(text(b, 50, y + 47, { size: 13, fill: C.paper }));
  });
  const cy = 178 + 6 * 72;
  body.push(rect(36, cy, 368, 124, { fill: "none", stroke: C.ochre, sw: 1.2, rx: 6, dash: "5 4" }));
  body.push(text("TESTED UNDER A STRICT CSP", 50, cy + 26, { size: 12, weight: 800, fill: C.ochre, ls: 1.6 }));
  ["script-src 'self', no inline script,", "no eval, in the e2e suite. The", "deployment enforces the base", "directives; the script policy is", "being rolled out."].forEach((l, i, a) => i < 5 && body.push(text(l, 50, cy + 48 + i * 15.5, { size: 13, fill: C.paper })));
  // API
  const ay = 750 + 70;
  body.push(`<path d="M110 750V${ay - 8}" stroke="${C.ochre}" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/>`);
  body.push(arrowHead(110, ay - 4, C.ochre, 8, 90));
  body.push(text("HTTPS, JSON, JWT header", 128, 795, { size: 14, weight: 700, fill: C.white }));
  body.push(`<circle class="req" r="5.5" fill="${C.ochre}" style="offset-path:path('M110 750V${ay - 8}')"/>`);
  body.push(rect(20, ay, 340, 168, { fill: C.deep, stroke: C.paper, sw: 1.5, rx: 10 }));
  body.push(text("REST API", 38, ay + 28, { size: 13, weight: 800, fill: C.ochre, ls: 2.2 }));
  body.push(text("Django backend", 38, ay + 58, { size: 20, weight: 700, fill: C.white }));
  ["shoonya-tp-core, a separate", "repository (fork of AI4Bharat", "Shoonya-Backend)"].forEach((l, i) => body.push(text(l, 38, ay + 84 + i * 19, { size: 14, fill: C.paper })));
  body.push(text("Base URL: REACT_APP_BASE_URL", 38, ay + 152, { size: 12, weight: 600, fill: C.ochre }));
  // AI4Bharat
  const by = ay + 168 + 46;
  body.push(`<path d="M404 750V${by - 6}" stroke="${C.paper}" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>`);
  body.push(arrowHead(404, by - 2, C.paper, 7, 90));
  body.push(rect(20, by, 400, 190, { fill: "none", stroke: C.paper, sw: 1.5, rx: 10, dash: "6 5" }));
  body.push(text("AI4BHARAT SERVICES", 38, by + 28, { size: 13, weight: 800, fill: C.ochre, ls: 1.8 }));
  body.push(text("still called from the browser:", 38, by + 54, { size: 14, fill: C.paper }));
  body.push(text("• transliteration suggestions", 38, by + 78, { size: 14, fill: C.white }));
  body.push(text("• read-only glossary lookups", 38, by + 99, { size: 14, fill: C.white }));
  body.push(text("blocked in the browser:", 38, by + 135, { size: 14, fill: C.paper }));
  body.push(text("• typing logs, glossary writes", 38, by + 159, { size: 14, fill: C.white }));
  const H = by + 190 + 26;
  const css = `
    .chip { animation: appear .6s cubic-bezier(.2,.7,.2,1) both; }
    @keyframes appear { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    .req { offset-distance: 0%; opacity: 0; animation: go 2.6s linear 1.2s infinite; }
    @keyframes go { 0% { offset-distance: 0%; opacity: 0; } 10% { opacity: 1; } 85% { offset-distance: 100%; opacity: 1; } 95%, 100% { offset-distance: 100%; opacity: 0; } }`;
  return svgDoc({ w: W, h: H, title: "Architecture: what runs where (narrow)", desc: "From top to bottom: a browser panel with React, MUI, Redux, a hash router, the Language Atlas pages, the app interior, the embedded Label Studio front end and request guards, tested under a strict script-src self policy; an arrow labelled HTTPS, JSON, JWT header to a separate Django REST API; and a dashed box of AI4Bharat services still called from the browser.", css, body: sheet(H, body.join("\n")) });
}

// ---------------------------------------------------------------------------------------------------------
function quality() {
  const gates = [
    { k: "GATE 1", name: "ESLint", job: "lint", l: ["no new problem in any file;", "unsafe sinks stay errors:", "eval, innerHTML, no-danger"] },
    { k: "GATE 2", name: "Jest", job: "unit", l: ["unit and integration tests,", "and a test count that", "may only grow"] },
    { k: "GATE 3", name: "Playwright", job: "e2e-mocked", l: ["production build, mocked API,", "desktop and 360 px phone:", "axe, XSS, privacy, session"] },
    { k: "GATE 4", name: "Strict CSP run", job: "e2e-mocked", l: ["same build, script-src 'self':", "public pages, main signed-in", "pages, task screens"] },
  ];
  const cycle = 10;
  const y0 = 170, step = 136, gh = 116;
  const yEnd = y0 + step * 3 + gh + 30;
  const body = [head("Four gates before", "a change merges", "In .github/workflows/ci.yml", "and package.json today.")];
  body.push(`<path d="M26 ${y0 - 24}V${yEnd}" stroke="${C.contour}" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/>`);
  let kf = "";
  gates.forEach((g, i) => {
    const y = y0 + i * step;
    const arrive = (((y - 6) - (y0 - 24)) / (yEnd - (y0 - 24))) * 8;
    const o = Math.max(0.5, ((arrive - 0.2) / cycle) * 100), o2 = ((arrive + 0.4) / cycle) * 100;
    kf += `@keyframes door${i} { 0%, ${o.toFixed(1)}% { transform: scaleX(1); } ${o2.toFixed(1)}%, 93% { transform: scaleX(.06); } 98%, 100% { transform: scaleX(1); } }\n`;
    body.push(rect(48, y, 372, gh, { fill: C.deep, stroke: C.paper, sw: 1.5, rx: 8 }));
    body.push(`<rect class="door" style="animation:door${i} ${cycle}s linear infinite" x="48" y="${y - 9}" width="372" height="6" rx="3" fill="${C.ochre}"/>`);
    body.push(text(g.k, 64, y + 26, { size: 12, weight: 800, fill: C.ochre, ls: 2 }));
    body.push(text(g.job, 404, y + 26, { size: 12, weight: 700, fill: C.paper, anchor: "end", ls: 1 }));
    body.push(text(g.name, 64, y + 50, { size: 20, weight: 700, fill: C.white }));
    g.l.forEach((l, j) => body.push(text(l, 64, y + 72 + j * 17, { size: 14, fill: C.paper })));
  });
  body.push(`<circle class="tok" r="7" fill="${C.ochre}" stroke="${C.ink}" stroke-width="1.5" style="offset-path:path('M26 ${y0 - 24}V${yEnd}')"/>`);
  body.push(`<g class="ok"><circle cx="26" cy="${yEnd + 18}" r="16" fill="${C.forest}" stroke="${C.ochre}" stroke-width="2.5"/><path d="M18 ${yEnd + 19}L24 ${yEnd + 25}L35 ${yEnd + 11}" fill="none" stroke="${C.ochre}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>`);
  const by = yEnd + 54;
  body.push(rect(24, by, 392, 130, { fill: C.deep, stroke: C.contour, sw: 1, rx: 4 }));
  body.push(text("JOBS", 40, by + 26, { size: 12, weight: 700, fill: C.ochre, ls: 1.8 }));
  body.push(text("lint: gate 1. unit: gate 2.", 40, by + 48, { size: 14, fill: C.paper }));
  body.push(text("e2e-mocked: gates 3 and 4.", 40, by + 66, { size: 14, fill: C.paper }));
  body.push(text("Node 22, on every pull request and", 40, by + 90, { size: 14, fill: C.paper }));
  body.push(text("every push to master.", 40, by + 108, { size: 14, fill: C.paper }));
  const H = by + 130 + 28;
  const css = `
    .door { transform-box: fill-box; transform-origin: left; }
    ${kf}
    .tok { offset-distance: 0%; animation: run ${cycle}s linear infinite; }
    @keyframes run { 0% { offset-distance: 0%; opacity: 0; } 2% { opacity: 1; } 80% { offset-distance: 100%; opacity: 1; } 84%, 100% { offset-distance: 100%; opacity: 0; } }
    .ok { animation: tick ${cycle}s linear infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes tick { 0%, 78% { opacity: .35; transform: scale(.92); } 84%, 94% { opacity: 1; transform: scale(1.08); } 100% { opacity: .35; transform: scale(.92); } }`;
  return svgDoc({ w: W, h: H, title: "Quality pipeline (narrow)", desc: "Four gates stacked from top to bottom: ESLint, Jest, Playwright end-to-end tests and a strict Content-Security-Policy run. A pulse travels down a rail beside them, opening each gate in turn, and ends in a check mark. The gates run in the lint, unit and e2e-mocked jobs.", css, body: sheet(H, body.join("\n")) });
}

write("pipeline-narrow.svg", pipeline());
write("languages-narrow.svg", languages());
write("architecture-narrow.svg", architecture());
write("quality-narrow.svg", quality());
console.log("narrow done");
