// Tests of scripts/fixtures/discover.js: the tool that drives the preview's production bundle once per role and view and
// lists the API requests the screens make. The browser is a fake: its pages call the registered route handler with
// scripted requests, so no Chromium, no Docker and no network are needed.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { FIXED_NOW } = require("../../e2e/support/clock");
const { requestKey } = require("../../e2e/support/requestKey");
const { stableStringify } = require("./requests");
const { discover, plantTokens, main } = require("./discover");

const API = "http://localhost:8010";
const WEB = "http://localhost:3010";
const MANIFEST = { users: { reviewer: 4, annotator: 2, superchecker: 3, manager: 5, owner: 6, admin: 7 }, projects: { "qa-published": 10 } };
const ROUTES = [
  { id: "projects", path: "/projects" },
  { id: "profile-self", path: "/profile/{self}" },
];

// A fake `chromium`. `script({ url, role })` returns the requests the page makes after `goto`:
// { method, url, postData?, status? }; `status` is what the (pretend) server answers when the request is let through.
function fakeChromium(script) {
  const log = { contexts: [], pages: [], closedContexts: 0, actions: [], fixedTimes: [], gotos: [] };
  return {
    log,
    launch: async () => ({
      newContext: async (options) => {
        const context = { options, initScripts: [], closed: false };
        log.contexts.push(context);
        return {
          addInitScript: async (fn, arg) => context.initScripts.push({ fn, arg }),
          newPage: async () => {
            const page = { handlers: [], listeners: [] };
            log.pages.push(page);
            return {
              clock: { setFixedTime: async (date) => log.fixedTimes.push(date) },
              route: async (pattern, handler) => page.handlers.push({ pattern, handler }),
              on: (event, listener) => page.listeners.push({ event, listener }),
              goto: async (url) => {
                log.gotos.push(url);
                const role = context.initScripts[0] ? context.initScripts[0].arg.role : undefined;
                for (const spec of script({ url, role, context })) {
                  const request = { method: () => spec.method, url: () => spec.url, postData: () => spec.postData || null, headers: () => ({}) };
                  let action = null;
                  const route = {
                    request: () => request,
                    continue: async () => (action = { type: "continue" }),
                    fulfill: async (given) => (action = { type: "fulfill", ...given }),
                    abort: async () => (action = { type: "abort" }),
                  };
                  for (const { handler } of page.handlers) await handler(route);
                  log.actions.push({ method: spec.method, url: spec.url, action });
                  if (action && action.type === "continue" && spec.status) {
                    for (const { event, listener } of page.listeners) {
                      if (event === "response") listener({ url: () => spec.url, status: () => spec.status, request: () => request });
                    }
                  }
                }
              },
              waitForLoadState: async () => {},
              waitForTimeout: async () => {},
              getByRole: () => ({ first: () => ({ click: async () => {} }) }),
            };
          },
          close: async () => {
            context.closed = true;
            log.closedContexts += 1;
          },
        };
      },
      close: async () => {},
    }),
  };
}

const tokensFor = async (role) => ({ access: `access-of-${role}`, refresh: `refresh-of-${role}` });

function run(script, overrides = {}) {
  const chromium = fakeChromium(script);
  return discover({ api: API, web: WEB, roles: [1, 5], routes: ROUTES, manifest: MANIFEST, chromium, tokensFor, waitMs: 0, ...overrides }).then((result) => ({ ...result, chromium }));
}

test("read-only requests pass through", async () => {
  const { chromium, observed } = await run(() => [
    { method: "GET", url: `${API}/projects/projects_list/optimized/?page=1` },
    { method: "POST", url: `${API}/workspaces/3/get_analytics/`, postData: JSON.stringify({ a: 1 }) },
    { method: "OPTIONS", url: `${API}/projects/` },
  ]);
  const actions = chromium.log.actions.map((a) => `${a.method} ${a.action.type}`);
  assert.deepEqual([...new Set(actions)].sort(), ["GET continue", "OPTIONS continue", "POST continue"]);
  assert.ok(observed.some((o) => o.method === "GET" && o.url.includes("projects_list")));
  assert.ok(!observed.some((o) => o.method === "OPTIONS"), "preflights are not requests of the screen");
});

test("discover blocks mutations and keeps them as not read-only", async () => {
  const { chromium, observed, blocked } = await run(() => [
    { method: "PATCH", url: `${API}/users/account/update/`, postData: JSON.stringify({ first_name: "x" }) },
    { method: "GET", url: `${API}/projects/7/archive/` },
    { method: "POST", url: `${API}/organizations/1/send_user_analytics/` },
    { method: "POST", url: `${API}/workspaces/3/get_analytics/`, postData: JSON.stringify({ send_mail: true }) },
  ]);
  for (const entry of chromium.log.actions) {
    assert.equal(entry.action.type, "fulfill", `${entry.method} ${entry.url} is answered by the route`);
    assert.equal(entry.action.status, 409);
    assert.deepEqual(JSON.parse(entry.action.body), { discover: "mutation blocked" });
  }
  assert.ok(observed.some((o) => o.method === "PATCH"), "the mutation is still observed");
  assert.ok(blocked.length >= 4);
  assert.ok(blocked.every((b) => b.key && b.role && b.route));
});

test("blocked mutations are merged into requests.json as not read-only", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "discover-"));
  const lines = [];
  const code = await main(["--out", dir, "--state-dir", dir, "--roles", "1,2,3,4,5,6"], {
    io: { out: (l) => lines.push(l), err: (l) => lines.push(l) },
    chromium: fakeChromium(() => [
      { method: "PATCH", url: `${API}/users/account/update/`, postData: JSON.stringify({ first_name: "x" }) },
      { method: "GET", url: `${API}/users/account/me/fetch/` },
    ]),
    tokensFor,
    manifest: MANIFEST,
    routes: ROUTES,
    waitMs: 0,
  });
  assert.equal(code, 0, lines.join("\n"));
  const file = JSON.parse(fs.readFileSync(path.join(dir, "requests.json"), "utf8"));
  const patch = file.find((e) => e.method === "PATCH");
  const get = file.find((e) => e.method === "GET");
  assert.equal(patch.readOnly, false);
  assert.match(patch.note, /^mutation/);
  assert.equal(get.readOnly, true);
  assert.deepEqual(get.roles, [1, 2, 3, 4, 5, 6]);
  assert.equal(get.key, requestKey({ method: "GET", url: "/users/account/me/fetch/" }));
  assert.equal(fs.readFileSync(path.join(dir, "requests.json"), "utf8"), stableStringify(file));
  assert.ok(lines.some((l) => /^blocked PATCH \/users\/account\/update\/ #/.test(l)));
  assert.ok(lines.some((l) => /^role 1: 2 views, 2 requests$/.test(l)));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("each view gets a fresh context with the clock fixed and the real tokens planted", async () => {
  const { chromium } = await run(() => []);
  // two roles x two views
  assert.equal(chromium.log.contexts.length, 4);
  assert.equal(chromium.log.closedContexts, 4);
  assert.equal(chromium.log.fixedTimes.length, 4);
  for (const date of chromium.log.fixedTimes) assert.equal(date.toISOString(), new Date(FIXED_NOW).toISOString());
  for (const context of chromium.log.contexts) {
    assert.equal(context.options.timezoneId, "Asia/Kolkata");
    assert.equal(context.options.locale, "en-IN");
    assert.deepEqual(context.options.viewport, { width: 1440, height: 900 });
    assert.equal(context.initScripts.length, 1);
    assert.equal(context.initScripts[0].fn, plantTokens);
    assert.match(context.initScripts[0].arg.access, /^access-of-[15]$/);
  }
  // each view is opened by its resolved path on the web origin
  assert.deepEqual(chromium.log.gotos.slice(0, 2), [`${WEB}/#/projects`, `${WEB}/#/profile/2`]);
  assert.deepEqual(chromium.log.gotos.slice(2), [`${WEB}/#/projects`, `${WEB}/#/profile/6`]);
});

test("plantTokens plants once per tab, as the app's own session guard expects", () => {
  const store = (initial = {}) => {
    const data = { ...initial };
    return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => (data[k] = String(v)) };
  };
  const session = store();
  const local = store();
  // Node 22+ has its own `localStorage` getter that warns when read: save and restore the property descriptors instead
  const names = ["sessionStorage", "localStorage"];
  const before = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, "sessionStorage", { value: session, configurable: true, writable: true });
  Object.defineProperty(globalThis, "localStorage", { value: local, configurable: true, writable: true });
  try {
    plantTokens({ email: "owner@preview.shoonya.invalid", access: "A1", refresh: "R1" });
    assert.equal(local.data.shoonya_access_token, "A1");
    assert.equal(local.data.shoonya_refresh_token, "R1");
    assert.equal(local.data.email_id, "owner@preview.shoonya.invalid");
    delete local.data.shoonya_access_token; // the app cleared the session (an expired token)
    plantTokens({ email: "owner@preview.shoonya.invalid", access: "A1", refresh: "R1" });
    assert.equal(local.data.shoonya_access_token, undefined, "a cleared session is not planted again on reload");
  } finally {
    names.forEach((name, i) => (before[i] ? Object.defineProperty(globalThis, name, before[i]) : delete globalThis[name]));
  }
});

test("401 answers are listed", async () => {
  const { unauthorized } = await run(({ url }) =>
    url.endsWith("/projects") ? [{ method: "GET", url: `${API}/projects/?page=1`, status: 401 }, { method: "GET", url: `${API}/ok/`, status: 200 }] : []
  );
  assert.equal(unauthorized.length, 2, "once per role");
  assert.deepEqual(unauthorized.map((u) => u.role).sort(), [1, 5]);
  assert.ok(unauthorized.every((u) => u.route === "projects" && u.key === "GET /projects/?page=1"));
});

test("other origins are only counted, never let through", async () => {
  const { chromium, external, observed } = await run(() => [
    { method: "GET", url: "https://fonts.example.test/css?family=x" },
    { method: "GET", url: "https://fonts.example.test/other.css" },
    { method: "POST", url: "https://elsewhere.example.test/collect", postData: "x" },
    { method: "GET", url: `${WEB}/static/js/main.js` },
    { method: "GET", url: "data:text/plain,hello" },
  ]);
  assert.equal(external["https://fonts.example.test"], 2 * 4);
  assert.equal(external["https://elsewhere.example.test"], 4);
  const byUrl = (needle) => chromium.log.actions.filter((a) => a.url.includes(needle)).map((a) => a.action.type);
  assert.ok(byUrl("fonts.example.test").every((t) => t === "abort"));
  assert.ok(byUrl("elsewhere.example.test").every((t) => t === "abort"));
  assert.ok(byUrl("/static/js/main.js").every((t) => t === "continue"), "the bundle's own origin passes");
  assert.ok(byUrl("data:").every((t) => t === "continue"));
  assert.equal(observed.length, 0, "only API requests are observed");
});

test("a view whose steps fail is reported and the run goes on", async () => {
  const routes = [{ id: "needs-click", path: "/projects", steps: [{ click: { role: "button", name: "Nope" } }] }, { id: "plain", path: "/projects" }];
  const chromium = fakeChromium(() => []);
  const original = chromium.launch;
  chromium.launch = async () => {
    const browser = await original();
    const makeContext = browser.newContext;
    browser.newContext = async (options) => {
      const context = await makeContext(options);
      const newPage = context.newPage;
      context.newPage = async () => {
        const page = await newPage();
        page.getByRole = () => ({ first: () => ({ click: async () => Promise.reject(new Error("locator not found with page text that must not be echoed")) }) });
        return page;
      };
      return context;
    };
    return browser;
  };
  const result = await discover({ api: API, web: WEB, roles: [1], routes, manifest: MANIFEST, chromium, tokensFor, waitMs: 0 });
  assert.deepEqual(result.failures, [{ role: 1, route: "needs-click" }]);
  assert.equal(result.views[1], 2);
});

test("refuses a non-local API or web origin with exit 2 before opening a browser", async () => {
  for (const flag of ["--api", "--web"]) {
    let launched = false;
    const lines = [];
    const code = await main([flag, "http://example.org:8010"], {
      io: { out: (l) => lines.push(l), err: (l) => lines.push(l) },
      chromium: { launch: async () => (launched = true) },
      tokensFor,
      manifest: MANIFEST,
      routes: ROUTES,
    });
    assert.equal(code, 2, flag);
    assert.equal(launched, false);
    assert.match(lines.join("\n"), /only localhost or 127\.0\.0\.1/);
  }
});

test("a partial --roles run does not rewrite requests.json", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "discover-partial-"));
  const lines = [];
  const code = await main(["--out", dir, "--state-dir", dir, "--roles", "1,2"], {
    io: { out: (l) => lines.push(l), err: (l) => lines.push(l) },
    chromium: fakeChromium(() => [{ method: "GET", url: `${API}/users/account/me/fetch/` }]),
    tokensFor,
    manifest: MANIFEST,
    routes: ROUTES,
    waitMs: 0,
  });
  assert.equal(code, 0);
  assert.ok(!fs.existsSync(path.join(dir, "requests.json")));
  assert.match(lines.join("\n"), /partial run/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a key that a run no longer sees is dropped and printed, and a false readOnly never becomes true", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "discover-rebuild-"));
  const gone = { key: "GET /gone/", method: "GET", path: "/gone/", roles: [5], readOnly: true };
  const held = { key: requestKey({ method: "GET", url: "/users/account/me/fetch/" }), method: "GET", path: "/users/account/me/fetch/", roles: [5], readOnly: false, note: "hand-judged" };
  fs.writeFileSync(path.join(dir, "requests.json"), stableStringify([gone, held]));
  const lines = [];
  const code = await main(["--out", dir, "--state-dir", dir], {
    io: { out: (l) => lines.push(l), err: (l) => lines.push(l) },
    chromium: fakeChromium(() => [{ method: "GET", url: `${API}/users/account/me/fetch/` }]),
    tokensFor,
    manifest: MANIFEST,
    routes: ROUTES,
    waitMs: 0,
  });
  assert.equal(code, 0);
  const file = JSON.parse(fs.readFileSync(path.join(dir, "requests.json"), "utf8"));
  assert.deepEqual(file.map((e) => e.key), [held.key]);
  assert.equal(file[0].readOnly, false);
  assert.equal(file[0].note, "hand-judged");
  assert.ok(lines.includes("dropped GET /gone/"));
  fs.rmSync(dir, { recursive: true, force: true });
});
