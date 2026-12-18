// Infographics for the README: pipeline, languages map, architecture, quality pipeline, design system.
// All are survey sheets on the forest ground (they read on GitHub's light and dark pages alike).
import { C, text, native, nativeWidth, plot, contours, ticks, svgDoc, write, arrowHead, esc } from "./lib.mjs";

const sheet = (w, h, extra = "") =>
  `<rect width="${w}" height="${h}" rx="20" fill="${C.forest}"/>${contours(w, h, { opacity: 0.55 })}${ticks(w, h, { opacity: 0.6 })}${extra}`;

const rect = (x, y, w, h, { fill = "none", stroke, sw = 1.5, rx = 4, dash, cls = "", style = "" } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${sw}"` : ""}${dash ? ` stroke-dasharray="${dash}"` : ""}${cls ? ` class="${cls}"` : ""}${style ? ` style="${style}"` : ""}/>`;

const title = (t, sub, w = 1000) =>
  text(t, 60, 64, { size: 30, weight: 800, fill: C.white, ls: -0.8 }) + text(sub, 60, 92, { size: 15, fill: C.paper });

// ---------------------------------------------------------------------------------------------------------
// 1. Pipeline
function pipeline() {
  const W = 1000;
  const H = 512;
  const xs = [110, 305, 500, 695, 890];
  const cy = 215;
  const stations = [
    { n: "01", name: "Collect", lines: ["Import a dataset or", "open a collection project"], who: "Owner / manager", shape: 0 },
    { n: "02", name: "Translate & edit", lines: ["Annotators work the task", "in the embedded editor"], who: "Annotator", shape: 1 },
    { n: "03", name: "Review", lines: ["Reviewers check and", "correct the annotators' work"], who: "Reviewer", shape: 2 },
    { n: "04", name: "Super-check", lines: ["A final check on", "reviewed work"], who: "Super Checker", shape: 5 },
    { n: "05", name: "Export", lines: ["Download the project", "as CSV, TSV or JSON"], who: "Owner / manager", shape: 4 },
  ];
  const cycle = 10;
  const pass = (x) => ((x - 40) / 920) * 8; // seconds into the cycle when the pulse reaches x
  const body = [];
  body.push(title("From source text to a clean dataset", "Five stations. A task moves left to right, and every hand-off is a role in the app."));
  // connectors
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i] + 56;
    const b = xs[i + 1] - 56;
    body.push(`<path d="M${a} ${cy}H${b}" stroke="${C.contour}" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/>`);
    body.push(arrowHead(b + 2, cy, C.ochre, 8));
  }
  stations.forEach((s, i) => {
    const x = xs[i];
    const d = (pass(x) - 0.5).toFixed(2);
    body.push(text(s.n, x, 145, { size: 14, weight: 800, fill: C.ochre, anchor: "middle", ls: 3 }));
    body.push(
      plot(s.shape, x, cy, 96, {
        fill: C.deep,
        stroke: C.contour,
        sw: 2.5,
        cls: "station",
        style: `animation-delay:${d}s`,
        survey: { stroke: C.paper, dash: true, opacity: 0.5 },
      })
    );
    body.push(text(s.name, x, 302, { size: 19, weight: 700, fill: C.white, anchor: "middle" }));
    body.push(text(s.lines[0], x, 326, { size: 13, fill: C.paper, anchor: "middle" }));
    body.push(text(s.lines[1], x, 343, { size: 13, fill: C.paper, anchor: "middle" }));
    body.push(rect(x - 70, 366, 140, 28, { fill: C.deep, stroke: C.paper, sw: 1.2 }));
    body.push(text(s.who, x, 385, { size: 12.5, weight: 600, fill: C.white, anchor: "middle" }));
  });
  body.push(`<circle class="pulse" r="7" fill="${C.ochre}" stroke="${C.ink}" stroke-width="1.5" style="offset-path:path('M40 ${cy}H960')"/>`);
  body.push(rect(60, 424, 880, 64, { fill: C.deep, stroke: C.contour, sw: 1, rx: 4 }));
  body.push(text("PROJECT STAGES IN THE APP", 78, 450, { size: 11.5, weight: 700, fill: C.ochre, ls: 2 }));
  body.push(text("Annotation  →  Review  →  Supercheck", 330, 451, { size: 14, weight: 600, fill: C.white }));
  body.push(text("ROLES", 78, 474, { size: 11.5, weight: 700, fill: C.ochre, ls: 2 }));
  body.push(text("Annotator, Reviewer, Super Checker, Workspace Manager, Organization Owner, Admin", 330, 475, { size: 13, fill: C.paper }));

  const css = `
    .station .fill { animation: lit ${cycle}s linear infinite; animation-delay: inherit; }
    .station { animation-delay: inherit; }
    @keyframes lit { 0% { fill: ${C.deep}; } 4% { fill: ${C.ochre}; } 13% { fill: ${C.ochre}; } 22%, 100% { fill: ${C.deep}; } }
    .pulse { offset-distance: 0%; animation: run ${cycle}s linear infinite; }
    @keyframes run { 0% { offset-distance: 0%; opacity: 0; } 2% { opacity: 1; } 80% { offset-distance: 100%; opacity: 1; } 84%, 100% { offset-distance: 100%; opacity: 0; } }
  `;
  return svgDoc({
    w: W,
    h: H,
    title: "Annotation pipeline",
    desc: "Five stations from left to right: collect, translate and edit, review, super-check, export. A pulse travels along the line and lights each station in turn. Under each station is the role that works it.",
    css,
    body: sheet(W, H, body.join("\n")),
  });
}

// ---------------------------------------------------------------------------------------------------------
// 2. Languages map
function languages() {
  const W = 1000;
  const H = 730;
  const tripura = [
    ["trp", "Kokborok", "data"],
    ["ccp", "Chakma", "open"],
    [null, "Mog", "open"],
    [null, "Mizo", "open"],
    [null, "Garo", "open"],
    ["bpy", "Bishnupriya", "open"],
    [null, "Halam", "open"],
    [null, "Reang", "open"],
    [null, "Jamatia", "open"],
    [null, "Noatia", "open"],
    [null, "Darlong", "open"],
    [null, "Kuki", "open"],
    [null, "Orang", "open"],
    [null, "Uchai", "open"],
  ];
  const dialects = [
    ["khas", "Khas Bangla"],
    ["syl", "Sylheti"],
    ["oak", "Noakhali"],
    ["ctg", "Chittagonian"],
    ["cumilla", "Cumilla"],
    ["mymensingh", "Mymensingh"],
    ["dhakaiya", "Dhakaiya"],
  ];
  const body = [];
  body.push(title("The sheet: languages of Tripura", "Fourteen plots on the landing page, plus the Bengali dialects a written-Bengali dataset can be mapped into."));
  const colX = (i) => 112 + i * 129;
  ["A", "B", "C", "D", "E", "F", "G"].forEach((l, i) =>
    body.push(text(l, colX(i), 128, { size: 12, weight: 700, fill: C.ochre, anchor: "middle", ls: 3, opacity: 0.85 }))
  );
  body.push(text("1", 44, 192, { size: 12, weight: 700, fill: C.ochre, anchor: "middle", opacity: 0.85 }));
  body.push(text("2", 44, 352, { size: 12, weight: 700, fill: C.ochre, anchor: "middle", opacity: 0.85 }));
  let grid = "";
  for (let i = 0; i <= 7; i++) grid += `M${colX(0) - 64 + i * 129} 138V424`;
  for (const y of [138, 281, 424]) grid += `M${colX(0) - 64} ${y}H${colX(6) + 65}`;
  body.push(`<path d="${grid}" stroke="${C.contour}" stroke-width="1" stroke-dasharray="2 5" opacity="0.45" fill="none"/>`);

  tripura.forEach(([nat, name, kind], i) => {
    const col = i % 7;
    const row = Math.floor(i / 7);
    const cx = colX(col);
    const cy = 190 + row * 143;
    const opts =
      kind === "data"
        ? { fill: C.vermilion, stroke: C.ochre, survey: { stroke: C.paper, opacity: 0.7 }, cls: "ap sw-data" }
        : { fill: C.water, stroke: C.contour, survey: { stroke: C.contour, dash: true, opacity: 0.8 }, cls: "ap sw-open" };
    body.push(plot(i, cx, cy - 6, 66, { ...opts, style: `--i:${i};animation-delay:${(0.1 + i * 0.09).toFixed(2)}s` }));
    if (nat) body.push(native(nat, cx, cy + 50, { size: nat === "ccp" ? 28 : 20, fill: C.white, anchor: "middle" }));
    body.push(text(name, cx, cy + 68, { size: 12, weight: 600, fill: C.paper, anchor: "middle" }));
  });

  // Written Bengali to dialects.
  body.push(text("WRITTEN BENGALI  →  BENGALI DIALECTS OF TRIPURA", 60, 468, { size: 12.5, weight: 700, fill: C.ochre, ls: 2.4 }));
  const rail = "M112 538V512H892";
  body.push(`<path d="${rail}" fill="none" stroke="${C.ochre}" stroke-width="2.5" stroke-dasharray="2 7" stroke-linecap="round"/>`);
  const dx = (i) => 290 + i * 100;
  dialects.forEach(([k], i) => {
    body.push(`<path d="M${dx(i)} 512V532" stroke="${C.ochre}" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round"/>`);
    body.push(arrowHead(dx(i), 534, C.ochre, 6, 90));
  });
  body.push(plot(5, 112, 590, 92, { fill: C.ochre, stroke: C.paper, survey: { stroke: C.ink, opacity: 0.6 }, cls: "ap", style: "animation-delay:1.6s" }));
  body.push(native("bn", 112, 658, { size: 24, fill: C.white, anchor: "middle" }));
  body.push(text("Bengali", 112, 676, { size: 12, weight: 600, fill: C.paper, anchor: "middle" }));
  dialects.forEach(([k, name], i) => {
    const shape = [8, 9, 10, 11, 12, 13, 3][i];
    body.push(
      plot(shape, dx(i), 590, 62, {
        fill: "none",
        stroke: C.paper,
        dash: "7 4",
        sw: 2.5,
        cls: "ap sw-dia",
        survey: { stroke: C.paper, dash: true, opacity: 0.45 },
        style: `--i:${i};animation-delay:${(1.7 + i * 0.1).toFixed(2)}s`,
      })
    );
    body.push(native(k, dx(i), 648, { size: k === "mymensingh" ? 16 : 18, fill: C.white, anchor: "middle" }));
    body.push(text(name, dx(i), 666, { size: 11, weight: 600, fill: C.paper, anchor: "middle" }));
  });
  body.push(`<circle class="rdot" r="5.5" fill="${C.ochre}" style="offset-path:path('${rail}')"/>`);

  // Map key.
  const ky = 704;
  body.push(rect(60, ky - 11, 16, 16, { fill: C.vermilion, stroke: C.ochre, sw: 1.5, rx: 3 }));
  body.push(text("Has datasets", 84, ky + 2, { size: 12.5, fill: C.paper }));
  body.push(rect(196, ky - 11, 16, 16, { fill: C.water, stroke: C.contour, sw: 1.5, rx: 3 }));
  body.push(text("Open: waiting for its first annotators", 220, ky + 2, { size: 12.5, fill: C.paper }));
  body.push(rect(474, ky - 11, 16, 16, { fill: "none", stroke: C.paper, sw: 1.5, rx: 3, dash: "4 2.5" }));
  body.push(text("Dialect: a language option in the app, datasets planned", 498, ky + 2, { size: 12.5, fill: C.paper }));

  const css = `
    .ap { animation: appear .7s cubic-bezier(.2,.7,.2,1) both; }
    @keyframes appear { from { opacity: 0; transform: translateY(12px) scale(.9); } to { opacity: 1; transform: none; } }
    .sw-open .fill { animation: glowO 12s ease-in-out infinite; animation-delay: calc(var(--i) * .5s + 3s); }
    @keyframes glowO { 0%, 10%, 100% { stroke: ${C.contour}; fill-opacity: 1; } 4% { stroke: ${C.ochre}; fill-opacity: .72; } }
    .sw-data .fill { animation: glowD 3s ease-in-out infinite; }
    @keyframes glowD { 0%, 100% { fill-opacity: 1; } 50% { fill-opacity: .8; } }
    .sw-dia .fill { animation: glowX 12s ease-in-out infinite; animation-delay: calc(var(--i) * .5s + 5s); }
    @keyframes glowX { 0%, 10%, 100% { stroke: ${C.paper}; } 4% { stroke: ${C.ochre}; } }
    .rdot { offset-distance: 0%; animation: rail 6s linear 2.4s infinite; opacity: 0; }
    @keyframes rail { 0% { offset-distance: 0%; opacity: 0; } 5% { opacity: 1; } 90% { offset-distance: 100%; opacity: 1; } 96%, 100% { offset-distance: 100%; opacity: 0; } }
  `;
  return svgDoc({
    w: W,
    h: H,
    title: "Languages of Tripura and Bengali dialects",
    desc: "A survey sheet. Top: fourteen plots for the languages of Tripura, with Kokborok filled vermilion because it has datasets and the others pale because they are open for their first annotators; Kokborok, Chakma and Bishnupriya are lettered in their own scripts. Bottom: written Bengali connected to seven dialect plots: Khas Bangla, Sylheti, Noakhali, Chittagonian, Cumilla, Mymensingh and Dhakaiya.",
    css,
    body: sheet(W, H, body.join("\n")),
  });
}

// ---------------------------------------------------------------------------------------------------------
// 3. Architecture
function architecture() {
  const W = 1000;
  const H = 580;
  const body = [];
  body.push(title("What runs where", "Only what this repository can show: the browser app, and the calls it makes."));
  // Browser panel
  body.push(rect(40, 116, 580, 420, { fill: C.deep, stroke: C.paper, sw: 1.5, rx: 10 }));
  body.push(text("BROWSER", 62, 144, { size: 12, weight: 800, fill: C.ochre, ls: 2.5 }));
  body.push(text("a static build: plain files, no server code in this repository", 168, 144, { size: 12, fill: C.paper }));
  const chips = [
    ["React 18 + MUI 5 + Redux", "thunk middleware, redux-persist"],
    ["React Router 6, HashRouter", "routes look like /#/projects"],
    ["Language Atlas pages", "landing, login sheet, sign-up, reset"],
    ["App interior", "projects, workspaces, datasets, admin"],
    ["Label Studio front-end", "vendored build for the task screens"],
    ["Request guards", "privacyGuard, sessionExpiry"],
  ];
  chips.forEach(([a, b], i) => {
    const x = 62 + (i % 2) * 276;
    const y = 166 + Math.floor(i / 2) * 84;
    body.push(rect(x, y, 262, 68, { fill: C.forest, stroke: C.contour, sw: 1.5, rx: 6, cls: "chip", style: `animation-delay:${(0.1 + i * 0.12).toFixed(2)}s` }));
    body.push(text(a, x + 14, y + 28, { size: 15, weight: 700, fill: C.white }));
    body.push(text(b, x + 14, y + 49, { size: 11.5, fill: C.paper }));
  });
  body.push(rect(62, 424, 538, 90, { fill: "none", stroke: C.ochre, sw: 1.2, rx: 6, dash: "5 4" }));
  body.push(text("TESTED UNDER A STRICT CSP", 78, 449, { size: 11.5, weight: 800, fill: C.ochre, ls: 2 }));
  body.push(text("script-src 'self', no inline script, no eval, in the e2e suite. The deployment", 78, 471, { size: 12.5, fill: C.paper }));
  body.push(text("enforces the base directives; the script policy is being rolled out.", 78, 489, { size: 12.5, fill: C.paper }));
  // API
  body.push(rect(720, 150, 240, 150, { fill: C.deep, stroke: C.paper, sw: 1.5, rx: 10 }));
  body.push(text("REST API", 740, 178, { size: 12, weight: 800, fill: C.ochre, ls: 2.5 }));
  body.push(text("Django backend", 740, 206, { size: 18, weight: 700, fill: C.white }));
  body.push(text("shoonya-tp-core, a separate", 740, 230, { size: 12.5, fill: C.paper }));
  body.push(text("repository (fork of AI4Bharat", 740, 247, { size: 12.5, fill: C.paper }));
  body.push(text("Shoonya-Backend)", 740, 264, { size: 12.5, fill: C.paper }));
  body.push(text("Base URL: REACT_APP_BASE_URL", 740, 289, { size: 11, weight: 600, fill: C.ochre }));
  // arrow browser -> api
  const ay = 225;
  body.push(`<path d="M622 ${ay}H714" stroke="${C.ochre}" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/>`);
  body.push(arrowHead(716, ay, C.ochre, 8));
  body.push(text("HTTPS, JSON", 668, ay - 26, { size: 12, weight: 700, fill: C.white, anchor: "middle" }));
  body.push(text("JWT header", 668, ay - 10, { size: 12, weight: 700, fill: C.white, anchor: "middle" }));
  body.push(`<circle class="req" r="5.5" fill="${C.ochre}" style="offset-path:path('M622 ${ay}H714')"/>`);
  body.push(`<circle class="res" r="5" fill="${C.water}" style="offset-path:path('M714 ${ay + 20}H622')"/>`);
  body.push(`<path d="M622 ${ay + 20}H714" stroke="${C.contour}" stroke-width="2" stroke-dasharray="3 7" stroke-linecap="round"/>`);
  // AI4Bharat services
  body.push(rect(720, 350, 240, 186, { fill: "none", stroke: C.paper, sw: 1.5, rx: 10, dash: "6 5" }));
  body.push(text("AI4BHARAT SERVICES", 740, 378, { size: 12, weight: 800, fill: C.ochre, ls: 2 }));
  body.push(text("still called from the browser:", 740, 402, { size: 12.5, fill: C.paper }));
  body.push(text("• transliteration suggestions", 740, 426, { size: 12.5, fill: C.white }));
  body.push(text("• read-only glossary lookups", 740, 446, { size: 12.5, fill: C.white }));
  body.push(text("blocked in the browser:", 740, 478, { size: 12.5, fill: C.paper }));
  body.push(text("• typing logs, glossary writes", 740, 498, { size: 12.5, fill: C.white }));
  body.push(`<path d="M622 440H700" stroke="${C.paper}" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>`);
  body.push(arrowHead(706, 440, C.paper, 7));
  const css = `
    .chip { animation: appear .6s cubic-bezier(.2,.7,.2,1) both; }
    @keyframes appear { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    .req, .res { offset-distance: 0%; opacity: 0; }
    .req { animation: go 2.6s linear 1.2s infinite; }
    .res { animation: go 2.6s linear 2.0s infinite; }
    @keyframes go { 0% { offset-distance: 0%; opacity: 0; } 10% { opacity: 1; } 85% { offset-distance: 100%; opacity: 1; } 95%, 100% { offset-distance: 100%; opacity: 0; } }
  `;
  return svgDoc({
    w: W,
    h: H,
    title: "Architecture: what runs where",
    desc: "A browser panel containing React, MUI and Redux, a hash router, the Language Atlas pages, the app interior, the embedded Label Studio front-end and request guards, tested under a strict script-src self policy. It calls a separate Django REST API over HTTPS with a JWT header. A dashed box shows the AI4Bharat services still called from the browser.",
    css,
    body: sheet(W, H, body.join("\n")),
  });
}

// ---------------------------------------------------------------------------------------------------------
// 4. Quality pipeline
function quality() {
  const W = 1000;
  const H = 520;
  const gates = [
    { x: 150, k: "GATE 1", name: "ESLint", lines: ["no new problem in any file;", "unsafe sinks stay errors:", "eval, innerHTML, no-danger"], job: "lint" },
    { x: 380, k: "GATE 2", name: "Jest", lines: ["unit and integration", "tests, and a test count", "that may only grow"], job: "unit" },
    { x: 610, k: "GATE 3", name: "Playwright", lines: ["production build, mocked", "API, desktop + 360 px:", "axe, XSS, privacy, session"], job: "e2e-mocked" },
    { x: 840, k: "GATE 4", name: "Strict CSP run", lines: ["same build, script-src", "'self': public pages, main", "signed-in pages, task screens"], job: "e2e-mocked" },
  ];
  const cycle = 10;
  const tx = (x) => ((x - 40) / 920) * 8;
  const body = [];
  body.push(title("Four gates before a change merges", "Everything here is in .github/workflows/ci.yml and package.json today."));
  const gy = 160;
  const gh = 140;
  // rail
  const ry = gy - 22; // the pulse runs along a rail above the cards, never over their text
  body.push(`<path d="M40 ${ry}H960" stroke="${C.contour}" stroke-width="2.5" stroke-dasharray="3 7" stroke-linecap="round"/>`);
  let kf = "";
  gates.forEach((g, i) => {
    const open = tx(g.x - 112);
    const o = ((open - 0.2) / cycle) * 100;
    const o2 = ((open + 0.4) / cycle) * 100;
    kf += `@keyframes door${i} { 0%, ${Math.max(0.5, o).toFixed(1)}% { transform: scaleY(1); } ${o2.toFixed(1)}%, 93% { transform: scaleY(.08); } 98%, 100% { transform: scaleY(1); } }\n`;
    body.push(rect(g.x - 104, gy, 208, gh, { fill: C.deep, stroke: C.paper, sw: 1.5, rx: 8 }));
    body.push(text(g.k, g.x - 90, gy + 26, { size: 11, weight: 800, fill: C.ochre, ls: 2.2 }));
    body.push(text(g.name, g.x - 90, gy + 52, { size: 19, weight: 700, fill: C.white }));
    g.lines.forEach((l, j) => body.push(text(l, g.x - 90, gy + 78 + j * 18, { size: 11.5, fill: C.paper })));
    // the door on the entry side
    body.push(`<rect class="door" style="animation:door${i} ${cycle}s linear infinite;transform-box:fill-box;transform-origin:top" x="${g.x - 112}" y="${ry - 12}" width="8" height="${gh + 34}" rx="3" fill="${C.ochre}"/>`);
  });
  // job brackets
  const bracket = (x1, x2, label) => {
    const y = gy + gh + 26;
    return (
      `<path d="M${x1} ${y - 8}V${y}H${x2}V${y - 8}" fill="none" stroke="${C.ochre}" stroke-width="1.5"/>` +
      text(label, (x1 + x2) / 2, y + 22, { size: 13, weight: 700, fill: C.white, anchor: "middle" })
    );
  };
  body.push(bracket(60, 240, "job: lint"));
  body.push(bracket(290, 470, "job: unit"));
  body.push(bracket(520, 940, "job: e2e-mocked"));
  body.push(text("Node 22, npm ci, on every pull request and push to master", 270, gy + gh + 74, { size: 12, fill: C.paper, anchor: "middle" }));
  body.push(text("build-e2e builds with a mock API host (no backend needed);", 730, gy + gh + 74, { size: 12, fill: C.paper, anchor: "middle" }));
  body.push(text("e2e-mocked runs desktop and mobile, then the CSP project", 730, gy + gh + 92, { size: 12, fill: C.paper, anchor: "middle" }));
  // trigger and result
  body.push(`<circle class="tok" r="7" fill="${C.ochre}" stroke="${C.ink}" stroke-width="1.5" style="offset-path:path('M40 ${ry}H960')"/>`);
  body.push(`<g class="ok"><circle cx="975" cy="${ry}" r="20" fill="${C.forest}" stroke="${C.ochre}" stroke-width="2.5"/><path d="M965 ${ry + 1}L972 ${ry + 8}L986 ${ry - 8}" fill="none" stroke="${C.ochre}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g>`);
  body.push(rect(60, 436, 880, 62, { fill: C.deep, stroke: C.contour, sw: 1, rx: 4 }));
  body.push(text("ALSO IN THE REPO", 78, 472, { size: 11.5, weight: 700, fill: C.ochre, ls: 2 }));
  body.push(text("e2e/csp.spec.js covers the public pages, the main signed-in pages and the task screens,", 252, 462, { size: 11.5, fill: C.paper }));
  body.push(text("and fails on any CSP violation, console CSP error or page error.", 252, 480, { size: 11.5, fill: C.paper }));
  const css = `
    .door { transform-box: fill-box; transform-origin: top; }
    ${kf}
    .tok { offset-distance: 0%; animation: run ${cycle}s linear infinite; }
    @keyframes run { 0% { offset-distance: 0%; opacity: 0; } 2% { opacity: 1; } 80% { offset-distance: 100%; opacity: 1; } 84%, 100% { offset-distance: 100%; opacity: 0; } }
    .ok { animation: tick ${cycle}s linear infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes tick { 0%, 78% { opacity: .35; transform: scale(.92); } 84%, 94% { opacity: 1; transform: scale(1.08); } 100% { opacity: .35; transform: scale(.92); } }
  `;
  return svgDoc({
    w: W,
    h: H,
    title: "Quality pipeline",
    desc: "A pulse travels from left to right through four gates, ESLint, Jest, Playwright end-to-end tests and a Content-Security-Policy enforcement run, opening each gate in turn and ending in a check mark. The gates run in the lint, unit and e2e-mocked jobs of the CI workflow.",
    css,
    body: sheet(W, H, body.join("\n")),
  });
}

// ---------------------------------------------------------------------------------------------------------
// 5. Design system palette
function design() {
  const W = 1000;
  const H = 360;
  const sw = [
    ["Forest Sheet", C.forest, "ground, primary", C.white],
    ["Deep Forest", C.deep, "darkest, keys", C.white],
    ["Contour Green", C.contour, "contours, lines", C.ink],
    ["Ochre", C.ochre, "invited", C.ink],
    ["Vermilion", C.vermilion, "has data", C.ink],
    ["Water Tint", C.water, "open", C.ink],
    ["Paper", C.paper, "surfaces", C.ink],
    ["Ink", C.ink, "text on paper", C.white],
  ];
  const body = [];
  body.push(title("Language Atlas palette", "Colour means something: vermilion = has data, water = open, ochre = invited, contour green = the land."));
  sw.forEach(([name, hex, role, fg], i) => {
    const x = 60 + i * 109;
    body.push(`<g class="sw" style="animation-delay:${(0.1 + i * 0.1).toFixed(2)}s">`);
    body.push(rect(x, 130, 96, 130, { fill: hex, stroke: C.paper, sw: 1.5, rx: 3 }));
    body.push(text(hex, x + 10, 246, { size: 12.5, weight: 700, fill: fg }));
    body.push(`</g>`);
    body.push(text(name, x, 286, { size: 12.5, weight: 700, fill: C.white }));
    body.push(text(role, x, 304, { size: 10.5, fill: C.paper }));
  });
  body.push(text("Hex values from src/ui/theme/tokens.js, mirrored as CSS custom properties and asserted by tokens.test.js.", 60, 336, { size: 12, fill: C.paper }));
  const css = `
    .sw { animation: appear .6s cubic-bezier(.2,.7,.2,1) both; }
    @keyframes appear { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  `;
  return svgDoc({
    w: W,
    h: H,
    title: "Language Atlas palette",
    desc: "Eight swatches: Forest Sheet 0F4C3A, Deep Forest 0A3629, Contour Green 2FA37A, Ochre E6A532, Vermilion E4572E, Water Tint BFE3E0, Paper E9F4F2 and Ink 0B1F1A, each with its role.",
    css,
    body: sheet(W, H, body.join("\n")),
  });
}

write("pipeline.svg", pipeline());
write("languages.svg", languages());
write("architecture.svg", architecture());
write("quality.svg", quality());
write("design-palette.svg", design());
console.log("infographics done");
