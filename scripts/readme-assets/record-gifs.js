#!/usr/bin/env node
/**
 * Records the README tour GIFs from a LOCAL production build with the repo's mocked API (e2e/support/mockApi.js).
 * Nothing here talks to a real server: every request to http://api.test is answered by the mock, and the
 * data shown (project names, the e-mail typed into the form) is invented.
 *
 *   npm run build:e2e                                   # PUBLIC_URL=/ REACT_APP_BASE_URL=http://api.test
 *   node scripts/readme-assets/record-gifs.js [name...] # names: landing login signup mobile (default: all)
 *
 * Needs: Playwright's Chromium (npx playwright install chromium), ffmpeg on PATH. Not run by CI or `npm test`.
 * Output: docs/assets/readme/tour-<name>.gif. Raw video goes to a temp directory.
 */
const { chromium } = require("@playwright/test");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { mockApi } = require("../../e2e/support/mockApi");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "docs", "assets", "readme");
const TMP = process.env.GIF_TMP || fs.mkdtempSync(path.join(os.tmpdir(), "readme-gifs-"));
const PORT = Number(process.env.GIF_PORT || 4181);
const BASE = `http://localhost:${PORT}`;
const DEMO_EMAIL = ["annotator", "preview.shoonya.invalid"].join("@"); // a made-up address on a reserved .invalid domain

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- invented data (nothing here comes from a server; the Sylheti project is only a label in the mock list: the
// front end offers Sylheti as a language, the backend's dialect support is separate and still pending) -------------------------------------------------------------------------------------------
const row = (id, title, type, stage, lang) => ({
  id,
  title,
  project_type: type,
  project_mode: "Annotation",
  project_stage: stage,
  tgt_language: lang,
  src_language: "English",
  workspace_id: 1,
  is_archived: false,
  is_published: true,
  description: "",
});
const PROJECTS = [
  row(1, "Kokborok question-answer review", "QuestionAnswerEditing", 1, "Kokborok"),
  row(2, "English to Kokborok word pairs", "MonolingualTranslation", 1, "Kokborok"),
  row(3, "Bengali to Sylheti sentences", "TranslationEditing", 2, "Sylheti"),
  row(4, "Chakma proverbs", "TranslationEditing", 3, "Chakma"),
];
const FIXTURES = {
  "GET /projects/projects_list/optimized": PROJECTS,
  "GET /projects/user-projects": { count: 1, results: [PROJECTS[0]] },
};

// ---- the on-screen pointer (recordVideo does not capture the OS cursor) ---------------------------------------
const POINTER_SCRIPT = () => {
  const make = () => {
    if (document.getElementById("__ptr")) return;
    const el = document.createElement("div");
    el.id = "__ptr";
    el.style.cssText =
      "position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;" +
      "background:rgba(230,165,50,.35);border:2px solid #E6A532;box-shadow:0 0 0 2px #0B1F1A;" +
      "pointer-events:none;z-index:2147483647;transition:transform .12s,background .12s;display:none";
    document.documentElement.appendChild(el);
    const move = (x, y) => {
      el.style.display = "block";
      el.style.left = x + "px";
      el.style.top = y + "px";
    };
    addEventListener("mousemove", (e) => move(e.clientX, e.clientY), true);
    addEventListener("pointerdown", (e) => { move(e.clientX, e.clientY); el.style.transform = "scale(.7)"; el.style.background = "rgba(230,165,50,.8)"; }, true);
    addEventListener("pointerup", () => { el.style.transform = ""; el.style.background = "rgba(230,165,50,.35)"; }, true);
    addEventListener("touchstart", (e) => { const t = e.touches[0]; move(t.clientX, t.clientY); el.style.transform = "scale(.7)"; el.style.background = "rgba(230,165,50,.8)"; }, true);
    addEventListener("touchend", () => { el.style.transform = ""; setTimeout(() => (el.style.display = "none"), 350); }, true);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", make);
  else make();
};

// ---- helpers ---------------------------------------------------------------------------------------------------
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

class Actor {
  constructor(page) {
    this.page = page;
    this.x = 40;
    this.y = 40;
  }
  async glide(x, y, ms = 600) {
    const steps = Math.max(8, Math.round(ms / 16));
    const { x: x0, y: y0 } = this;
    for (let i = 1; i <= steps; i++) {
      const k = ease(i / steps);
      await this.page.mouse.move(x0 + (x - x0) * k, y0 + (y - y0) * k);
      await sleep(16);
    }
    this.x = x;
    this.y = y;
  }
  async center(locator) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  async hover(locator, ms = 600) {
    const { x, y } = await this.center(locator);
    await this.glide(x, y, ms);
  }
  async click(locator, ms = 600) {
    await this.hover(locator, ms);
    await sleep(120);
    await this.page.mouse.down();
    await sleep(80);
    await this.page.mouse.up();
  }
  async scroll(dy, ms = 1500) {
    const steps = Math.round(ms / 16);
    let done = 0;
    for (let i = 1; i <= steps; i++) {
      const target = dy * ease(i / steps);
      await this.page.mouse.wheel(0, target - done);
      done = target;
      await sleep(16);
    }
  }
  async tap(locator) {
    const { x, y } = await this.center(locator);
    await this.page.touchscreen.tap(x, y);
  }
  async type(locator, str, delay = 55) {
    await locator.focus();
    await this.page.keyboard.type(str, { delay });
  }
}

async function newRecording(browser, { viewport, mobile = false, mock = {} }) {
  const dir = path.join(TMP, "raw");
  fs.mkdirSync(dir, { recursive: true });
  const context = await browser.newContext({
    viewport,
    recordVideo: { dir, size: viewport },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: "light",
  });
  await context.addInitScript(POINTER_SCRIPT);
  const page = await context.newPage();
  const t0 = Date.now();
  await mockApi(page, { fixtures: FIXTURES, ...mock });
  return { context, page, t0, actor: new Actor(page) };
}

async function finish({ context, page, t0 }, name, { startAt, length }) {
  const video = page.video();
  await context.close();
  const raw = await video.path();
  const dest = path.join(TMP, `${name}.webm`);
  fs.renameSync(raw, dest);
  return { file: dest, startAt, length };
}

// ---- scenarios ---------------------------------------------------------------------------------------------------
const SCENARIOS = {
  // Desktop: the map zooms in, choose two languages, scroll the page, back to the top.
  async landing(browser) {
    const rec = await newRecording(browser, { viewport: { width: 1200, height: 700 } });
    const { page, actor } = rec;
    await page.goto(`${BASE}/#/`);
    const tStart = (Date.now() - rec.t0) / 1000; // the recording shows the page from the navigation
    await page.evaluate(() => document.fonts.ready);
    await sleep(3600); // India, then the zoom
    await actor.glide(900, 360, 500);
    await actor.click(page.getByRole("tab", { name: /^Bengali/ }), 700);
    await sleep(1300);
    await actor.click(page.getByRole("tab", { name: /^Kokborok/ }), 700);
    await sleep(1800);
    await actor.scroll(700, 1400);
    await sleep(400);
    await actor.scroll(-700, 1100);
    await sleep(200);
    return finish(rec, "landing", { startAt: Math.max(0, tStart - 0.3), length: 9.6 });
  },

  // Desktop: open the login sheet, type, sign in, land on the project list (mock API, invented projects).
  async login(browser) {
    const rec = await newRecording(browser, { viewport: { width: 1200, height: 700 } });
    const { page, actor } = rec;
    await page.emulateMedia({ reducedMotion: "reduce" }); // no entrance animation: start on a settled sheet
    await page.goto(`${BASE}/#/`);
    await page.evaluate(() => document.fonts.ready);
    await sleep(600);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const startAt = (Date.now() - rec.t0) / 1000;
    await actor.glide(1050, 60, 300);
    await actor.click(page.getByRole("button", { name: "Log in" }).first(), 700);
    await sleep(900);
    await actor.click(page.getByLabel("Email"), 600);
    await actor.type(page.getByLabel("Email"), DEMO_EMAIL, 40);
    await page.keyboard.press("Tab");
    await page.keyboard.type("not-a-real-pass", { delay: 45 });
    await sleep(300);
    await actor.click(page.getByRole("dialog").getByRole("button", { name: /^Log in$/ }), 700);
    await page.waitForURL(/#\/projects/);
    await sleep(1800);
    await actor.hover(page.getByRole("button", { name: "View" }).nth(1), 800);
    await sleep(500);
    return finish(rec, "login", { startAt, length: (Date.now() - rec.t0) / 1000 - startAt });
  },

  // Desktop: the invitation-only join panel, then the sign-up form with its inline errors.
  async signup(browser) {
    const rec = await newRecording(browser, { viewport: { width: 1200, height: 700 } });
    const { page, actor } = rec;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${BASE}/#/`);
    await page.evaluate(() => document.fonts.ready);
    await sleep(600);
    const startAt = (Date.now() - rec.t0) / 1000;
    await actor.glide(400, 400, 300);
    await actor.click(page.getByRole("button", { name: "Join a language" }).first(), 500);
    await sleep(1200);
    await actor.click(page.getByRole("dialog").getByRole("button", { name: "Close" }), 500);
    await sleep(300);
    await page.goto(`${BASE}/#/invite/demo-code`);
    await page.getByRole("heading", { level: 1, name: "Create new account" }).waitFor();
    await sleep(500);
    await actor.click(page.getByRole("button", { name: "Create account" }), 500);
    await sleep(1100);
    await actor.click(page.getByLabel("Email"), 350);
    await actor.type(page.getByLabel("Email"), DEMO_EMAIL, 14);
    await page.getByLabel("Username").focus();
    await page.keyboard.type("Demo annotator", { delay: 14 });
    await page.getByLabel("Password", { exact: true }).focus();
    await page.keyboard.type("Str0ng!pass", { delay: 14 });
    await page.getByLabel("Confirm password").focus();
    await page.keyboard.type("different", { delay: 14 });
    await actor.click(page.getByRole("button", { name: "Create account" }), 500);
    await sleep(900);
    return finish(rec, "signup", { startAt, length: (Date.now() - rec.t0) / 1000 - startAt });
  },

  // Phone, 360 x 740: scroll to the map, choose a language, open the login sheet.
  async mobile(browser) {
    const rec = await newRecording(browser, { viewport: { width: 360, height: 740 }, mobile: true });
    const { page, actor } = rec;
    await page.goto(`${BASE}/#/`);
    const tStart = (Date.now() - rec.t0) / 1000;
    await page.evaluate(() => document.fonts.ready);
    await sleep(1500);
    await actor.scroll(560, 1200);
    await sleep(200);
    await actor.tap(page.getByRole("tab", { name: /^Bengali/ }));
    await sleep(1300);
    await actor.scroll(-700, 1000);
    await sleep(200);
    await actor.tap(page.getByRole("button", { name: "Log in" }).first());
    await sleep(1800);
    return finish(rec, "mobile", { startAt: tStart + 0.3, length: 8.8 }); // the entrance is skipped to save bytes
  },
};

// ---- video to GIF: two-pass palette ----------------------------------------------------------------------------
function toGif({ file, startAt, length }, name, { width, fps = 10, colors = 40, lossy = 90, hold = 1.8 }) {
  const palette = path.join(TMP, `${name}-palette.png`);
  const out = path.join(OUT, `tour-${name}.gif`);
  const base = ["-v", "error", "-y", "-ss", startAt.toFixed(2), "-t", String(length), "-i", file];
  // The last frame is held for `hold` seconds so the loop does not restart before the final state can be read.
  const filters = `fps=${fps},scale=${width}:-1:flags=lanczos,tpad=stop_mode=clone:stop_duration=${hold}`;
  let r = spawnSync("ffmpeg", [...base, "-vf", `${filters},palettegen=max_colors=${colors}:stats_mode=diff`, palette], { stdio: "inherit" });
  if (r.status) throw new Error("palettegen failed");
  r = spawnSync(
    "ffmpeg",
    [...base, "-i", palette, "-lavfi", `${filters}[x];[x][1:v]paletteuse=dither=none:diff_mode=rectangle`, "-loop", "0", out],
    { stdio: "inherit" }
  );
  if (r.status) throw new Error("paletteuse failed");
  // Optional size pass: gifsicle (brew install gifsicle) with lossy LZW. Skipped when it is not installed.
  const opt = spawnSync("gifsicle", ["-O3", `--lossy=${lossy}`, out, "-o", out], { stdio: "inherit" });
  if (opt.error) console.warn("gifsicle not found: GIF left unoptimised");
  return out;
}

const GIF_SETTINGS = {
  landing: { width: 800, colors: 36, lossy: 120 },
  login: { width: 800, colors: 36, lossy: 110 },
  signup: { width: 800, colors: 36, lossy: 110 },
  mobile: { width: 320, fps: 8, colors: 24, lossy: 170 }, // a 360 px viewport, scaled down to keep the GIF small
};

async function main() {
  const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENARIOS);
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn("npx", ["serve", "-s", "build", "-l", String(PORT)], { cwd: ROOT, stdio: "ignore" });
  try {
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(BASE)).ok) break;
      } catch {
        await sleep(300);
      }
    }
    const browser = await chromium.launch();
    for (const name of wanted) {
      console.log("recording", name);
      const result = await SCENARIOS[name](browser);
      const gif = toGif(result, name, GIF_SETTINGS[name]);
      console.log("wrote", gif, (fs.statSync(gif).size / 1024).toFixed(0) + " KB");
    }
    await browser.close();
  } finally {
    server.kill();
  }
  console.log("raw video kept in", TMP);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
