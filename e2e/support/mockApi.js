const fs = require("node:fs");
const path = require("node:path");
const { fixClock } = require("./clock");
const { baseKey, requestKey } = require("./requestKey");
const { accountFor } = require("./roles");

const API = "http://api.test";
// Role mode lets a page reach only these hosts (the served bundle and the mocked API). Everything else is aborted: the
// transliteration and glossary services are live, and a test must neither read nor write there (K-122).
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "api.test"]);
const isForeign = (url) => /^https?:$/.test(url.protocol) && !LOCAL_HOSTS.has(url.hostname);

const ME = {
  id: 1,
  email: "test@example.com",
  role: 5,
  organization: { id: 1, title: "Test" },
};

const json = (route, status, body) =>
  route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: status === 204 ? "" : JSON.stringify(body),
  });

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

const recordings = new Map();

// The recorded answers of one role, read once per process into a cache of its own: a spec that requires the fixture
// file and changes what it got cannot change what a later test is answered.
function recording(role) {
  if (!recordings.has(role)) {
    const file = path.join(__dirname, "..", "fixtures", "real", `role-${role}.json`);
    recordings.set(role, JSON.parse(fs.readFileSync(file, "utf8")));
  }
  return recordings.get(role);
}

// "GET /a/?q=1" and "GET /a?q=1" name the same override.
const withoutSlash = (key) => key.replace(/^(\S+ [^ ?]*)\/(?=$|\?| #)/, "$1");

// Returns the lookup over `overrides`: the exact key, then "METHOD /path", then the longest key ending in "*" that
// starts the request's key. The first two ignore a trailing slash of the path; a "*" key is taken as written.
function overrideLookup(overrides) {
  const exact = new Map();
  const prefixes = [];
  for (const [name, override] of Object.entries(overrides)) {
    if (name.endsWith("*")) {
      prefixes.push([name.slice(0, -1), override]);
      continue;
    }
    const plain = withoutSlash(name);
    if (exact.has(plain)) throw new Error(`mockApi: two overrides for ${plain}`);
    exact.set(plain, override);
  }
  prefixes.sort(([a], [b]) => b.length - a.length);
  return (key, base) =>
    exact.get(withoutSlash(key)) ??
    exact.get(withoutSlash(base)) ??
    prefixes.find(([prefix]) => key.startsWith(prefix))?.[1];
}

async function answerWithOverride(route, request, override) {
  const answer = typeof override === "function" ? await override(request) : override;
  const { status = 200, body, delayMs } = answer;
  if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
  return json(route, status, body);
}

/**
 * Intercepts every request to http://api.test so the e2e suite needs no backend. Two modes:
 *
 * Legacy (no `role`): `fixtures` maps "METHOD /path" (trailing slash optional) to a response body, or to a function of
 * the request that returns one; it is consulted before the defaults (role-5 `me`, `[]` for GET, `{}` otherwise).
 *
 * Role mode (`role` 1-6): answers from e2e/fixtures/real/role-<role>.json, recorded from the seeded, pinned backend,
 * and fixes the page clock first (the screens put `new Date()` in request bodies). `overrides` maps a requestKey,
 * "METHOD /path" (trailing slash optional in both) or a prefix ending in "*" to `{ status = 200, body, delayMs }` or
 * `(request) => ({ status, body })`. With `strict` (the default) a request with no answer gets 501 and is listed in
 * `unmatched`. Requests to any other host are aborted; a test's own page.route for one wins.
 *
 * In both modes `login` picks the outcome of POST /users/auth/jwt/create and `session: "expired"` makes every other
 * call answer 401 like an expired access token. Returns `{ calls, unmatched, expectNoUnmatched() }`.
 */
async function mockApi(page, { login = "ok", session = "valid", fixtures, role, strict, overrides } = {}) {
  const roleMode = role !== undefined;
  if (roleMode && fixtures !== undefined) throw new Error("mockApi: use overrides with role");
  if (!roleMode && (overrides !== undefined || strict !== undefined)) {
    throw new Error("mockApi: overrides and strict need a role");
  }

  const calls = [];
  const unmatched = [];
  const handle = {
    calls,
    unmatched,
    expectNoUnmatched() {
      if (unmatched.length) throw new Error(`mockApi: no fixture for: ${unmatched.join(", ")}`);
    },
  };

  let recorded;
  let findOverride;
  if (roleMode) {
    accountFor(role); // throws `unknown role <n>`
    recorded = recording(role);
    findOverride = overrideLookup(overrides || {});
    await fixClock(page);
    // On the context, so that any page.route of the test wins over it, whenever it was added.
    await page.context().route(isForeign, (route) => route.abort());
  }

  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();

    // CORS preflight for the JSON POSTs and the Authorization header.
    if (method === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
          "access-control-allow-headers": "*",
        },
      });
    }

    const sent = { method, url: request.url(), body: request.postData() };
    const key = requestKey(sent);
    calls.push({ method, key, url: sent.url, body: sent.body });

    if (method === "POST" && pathname === "/users/auth/jwt/create") {
      switch (login) {
        case "ok":
          return json(route, 200, { access: "a", refresh: "r" });
        case "fail":
          return json(route, 401, { message: "Invalid credentials" });
        case "noMessage":
          return json(route, 500, {});
        case "networkError":
          return route.abort();
        default:
          throw new Error(`Unknown login mode: ${login}`);
      }
    }

    if (session === "expired") {
      return json(route, 401, {
        detail: "Given token not valid for any token type",
        code: "token_not_valid",
      });
    }

    const fallback = method === "GET" ? [] : {};

    if (roleMode) {
      const override = findOverride(key, baseKey(sent));
      if (override !== undefined) return answerWithOverride(route, request, override);
      if (has(recorded, key)) return json(route, recorded[key].status, recorded[key].body);
      if (strict === false) return json(route, 200, fallback);
      unmatched.push(key);
      return json(route, 501, { mockApi: "no fixture", key });
    }

    const byPath = fixtures || {};
    const fixture = byPath[`${method} ${pathname}`] ?? byPath[`${method} ${pathname.replace(/\/$/, "")}`];
    if (fixture !== undefined) {
      return json(route, 200, typeof fixture === "function" ? fixture(request) : fixture);
    }

    if (method === "GET" && pathname === "/users/account/me/fetch/") {
      return json(route, 200, ME);
    }

    return json(route, 200, fallback);
  });

  return handle;
}

module.exports = { mockApi };
