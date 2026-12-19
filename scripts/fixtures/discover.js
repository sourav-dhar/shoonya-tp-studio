#!/usr/bin/env node
// Lists the API requests the logged-in screens make, per role, by driving the preview's production bundle in Chromium and
// writes them to e2e/fixtures/requests.json (the recorder replays the read-only ones).
//
//   node scripts/fixtures/discover.js [--api http://localhost:8010] [--web http://localhost:3010] [--roles 1,2,...]
//                                     [--out e2e/fixtures] [--state-dir ops/preview/.state]
//
// What it promises (P-98): it never changes the seed. Every request that `isReadOnly` rejects is answered by the browser
// route with 409 and never reaches the backend (it is still listed, as not read-only); every role and view gets a fresh
// browser context (a 401 would log the role out for the rest of a shared one); other origins are aborted and only
// counted. It refuses an --api or --web that is not localhost or 127.0.0.1 (exit 2): it carries real throwaway tokens.
//
// Per role: one login. Per view of e2e/routes.js: a new context (Asia/Kolkata, en-IN, 1440 x 900) with the role's tokens
// planted before the page's scripts run, the clock fixed (FIXED_NOW), `#<path>` opened, the network settled, the view's
// steps run, the network settled again. Output: `role <n>: <k> views, <m> requests`, `blocked <key>`, `dropped <key>`,
// `flipped <key>`, `external <origin> <count>`, `401 <role> <route id> <key>`, `steps failed <role> <route id>`.
// Exit 0 ok; 1 a view failed or a file is unreadable; 2 usage or a non-local origin.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { requestKey } = require("../../e2e/support/requestKey");
const { fixClock } = require("../../e2e/support/clock");
const { ROLE_ACCOUNTS, accountFor } = require("../../e2e/support/roles");
const { ROUTES, resolvePath, runSteps } = require("../../e2e/routes");
const { isReadOnly } = require("./classify");
const { mergeRequests, stableStringify } = require("./requests");
const { ROOT, localOnly, login, passwordFor } = require("./preflight");

const ALL_ROLES = [1, 2, 3, 4, 5, 6];
const BLOCKED_BODY = JSON.stringify({ discover: "mutation blocked" });

// Runs in the page before any script, once per tab (the same guard as e2e/support/session.js: a session the app has
// cleared must not be planted again on reload). Self-contained: Playwright serialises it.
function plantTokens({ email, access, refresh }) {
  if (!sessionStorage.getItem("seeded")) {
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("shoonya_access_token", access);
    localStorage.setItem("shoonya_refresh_token", refresh);
    localStorage.setItem("email_id", email);
  }
}

function pathOf(url) {
  const parsed = new URL(url);
  return parsed.pathname + parsed.search;
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch (error) {
    return null;
  }
}

async function settle(page, waitMs) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(waitMs);
}

async function discover({ api, web, roles = ALL_ROLES, routes = ROUTES, manifest, chromium, tokensFor, waitMs = 1000 }) {
  const apiOrigin = new URL(api).origin;
  const webOrigin = new URL(web).origin;
  const observed = [];
  const blocked = [];
  const unauthorized = [];
  const failures = [];
  const external = {};
  const views = {};
  const browser = await chromium.launch();
  try {
    for (const role of roles) {
      const { access, refresh } = await tokensFor(role);
      const { email } = accountFor(role);
      views[role] = 0;
      for (const route of routes) {
        views[role] += 1;
        const context = await browser.newContext({ timezoneId: "Asia/Kolkata", locale: "en-IN", viewport: { width: 1440, height: 900 } });
        try {
          await context.addInitScript(plantTokens, { email, access, refresh });
          const page = await context.newPage();
          await fixClock(page);
          await page.route("**/*", async (browserRoute) => {
            const request = browserRoute.request();
            const url = request.url();
            if (/^(data|blob|about):/i.test(url)) return browserRoute.continue();
            const origin = originOf(url);
            if (origin === webOrigin) return browserRoute.continue();
            if (origin !== apiOrigin) {
              external[origin] = (external[origin] || 0) + 1;
              return browserRoute.abort();
            }
            const method = request.method();
            if (method === "OPTIONS") return browserRoute.continue();
            const body = request.postData() || undefined;
            observed.push({ method, url, body, role });
            if (isReadOnly(method, pathOf(url), { body })) return browserRoute.continue();
            blocked.push({ role, route: route.id, key: requestKey({ method, url, body }) });
            return browserRoute.fulfill({
              status: 409,
              contentType: "application/json",
              headers: { "Access-Control-Allow-Origin": webOrigin },
              body: BLOCKED_BODY,
            });
          });
          page.on("response", (response) => {
            if (originOf(response.url()) === apiOrigin && response.status() === 401) {
              const request = response.request();
              unauthorized.push({ role, route: route.id, key: requestKey({ method: request.method(), url: request.url(), body: request.postData() || undefined }) });
            }
          });
          try {
            await page.goto(`${webOrigin}/#${resolvePath(route, manifest, role)}`);
            await settle(page, waitMs);
            await runSteps(page, route);
            await settle(page, waitMs);
          } catch (error) {
            // the message may quote page text: record only where it happened
            failures.push({ role, route: route.id });
          }
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
  return { observed, blocked, external, unauthorized, failures, views };
}

function parseArgs(argv) {
  const args = { api: "http://localhost:8010", web: "http://localhost:3010", roles: null, out: null, stateDir: null, root: null };
  const known = { "--api": "api", "--web": "web", "--roles": "roles", "--out": "out", "--state-dir": "stateDir", "--root": "root" };
  for (let i = 0; i < argv.length; i += 2) {
    const name = known[argv[i]];
    if (!name || argv[i + 1] === undefined) return null;
    args[name] = argv[i + 1];
  }
  return args;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" && fallback !== undefined) return fallback;
    throw new Error(`${path.basename(file)} cannot be read as JSON`);
  }
}

// `deps` (tests only): io, chromium, tokensFor, manifest, routes, waitMs.
async function main(argv, deps = {}) {
  const io = deps.io || { out: (line) => console.log(line), err: (line) => console.error(line) };
  const args = parseArgs(argv);
  if (!args) {
    io.err("usage: discover.js [--api <url>] [--web <url>] [--roles 1,2,...] [--out <dir>] [--state-dir <dir>]");
    return 2;
  }
  let api;
  let web;
  try {
    api = localOnly(args.api).origin;
    web = localOnly(args.web).origin;
  } catch (error) {
    io.err(error.message);
    return 2;
  }
  let roles = ALL_ROLES;
  if (args.roles !== null) {
    roles = args.roles.split(",").map(Number);
    if (!roles.length || roles.some((role) => !ALL_ROLES.includes(role)) || new Set(roles).size !== roles.length) {
      io.err("--roles must be a list of the roles 1 to 6");
      return 2;
    }
  }
  const root = args.root ? path.resolve(args.root) : ROOT;
  const out = path.resolve(args.out || path.join(root, "e2e", "fixtures"));
  const stateDir = path.resolve(args.stateDir || path.join(root, "ops", "preview", ".state"));
  try {
    const manifest = deps.manifest || readJson(path.join(stateDir, "manifest.json"));
    const previous = readJson(path.join(out, "requests.json"), []);
    const tokensFor =
      deps.tokensFor ||
      (async (role) => {
        const key = ROLE_ACCOUNTS[role];
        return login(api, accountFor(role).email, passwordFor(path.join(stateDir, "accounts.local.json"), key), { role });
      });
    const chromium = deps.chromium || require("@playwright/test").chromium;
    const result = await discover({ api, web, roles, routes: deps.routes || ROUTES, manifest, chromium, tokensFor, waitMs: deps.waitMs === undefined ? 1000 : deps.waitMs });
    const merged = mergeRequests(previous, result.observed);
    for (const role of roles) {
      const count = merged.entries.filter((entry) => entry.roles.includes(role)).length;
      io.out(`role ${role}: ${result.views[role]} views, ${count} requests`);
    }
    for (const key of [...new Set(result.blocked.map((b) => b.key))].sort()) io.out(`blocked ${key}`);
    for (const key of merged.dropped) io.out(`dropped ${key}`);
    for (const key of merged.flipped) io.out(`flipped ${key}`);
    for (const origin of Object.keys(result.external).sort()) io.out(`external ${origin} ${result.external[origin]}`);
    for (const item of result.unauthorized) io.out(`401 ${item.role} ${item.route} ${item.key}`);
    for (const item of result.failures) io.out(`steps failed ${item.role} ${item.route}`);
    const readOnly = merged.entries.filter((entry) => entry.readOnly).length;
    io.out(`total ${merged.entries.length} requests (${readOnly} read-only, ${merged.entries.length - readOnly} not)`);
    if (result.failures.length) {
      io.out("a view failed: requests.json is not written");
      return 1;
    }
    if (roles.length !== ALL_ROLES.length) {
      io.out("partial run: requests.json is not written (a run lists only the roles it visited)");
      return 0;
    }
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, "requests.json"), stableStringify(merged.entries));
    io.out(`wrote ${path.join(path.relative(root, out) || ".", "requests.json")}`);
    return 0;
  } catch (error) {
    io.err(`discover: ${error.message}`);
    return 1;
  }
}

module.exports = { discover, plantTokens, main };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
