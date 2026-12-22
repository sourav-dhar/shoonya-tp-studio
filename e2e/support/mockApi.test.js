// The lookup order, strictness and refusals of mockApi, without a browser: a stub page hands requests to the handler
// that mockApi registers. The behaviour in a real browser is e2e/roles-smoke.spec.js.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { mockApi } = require("./mockApi");
const { requestKey } = require("./requestKey");
const { FIXED_NOW } = require("./clock");
const requests = require("../fixtures/requests.json");

const API = "http://api.test";
const XLIT = "https://xlit-api.ai4bharat.org";

function stubPage() {
  const handlers = [];
  const contextHandlers = [];
  const log = [];
  return {
    log,
    handlers,
    context: () => ({
      async route(matches, handler) {
        log.push("context route");
        contextHandlers.push({ matches, handler });
      },
    }),
    clock: {
      async setFixedTime(date) {
        log.push(`clock ${date.toISOString()}`);
      },
    },
    async route(pattern, handler) {
      log.push(`route ${pattern}`);
      handlers.push({ prefix: pattern.replace(/\*\*$/, ""), handler });
    },
    // Returns what the handler did with the request, or null when no route covers the URL.
    async send(path, { method = "GET", body = null, origin = API } = {}) {
      const url = `${origin}${path}`;
      const route =
        handlers.find((h) => url.startsWith(h.prefix)) || contextHandlers.find((h) => h.matches(new URL(url)));
      if (!route) return null;
      let done = null;
      const request = { url: () => url, method: () => method, postData: () => body };
      await route.handler({
        request: () => request,
        async fulfill(response) {
          done = {
            status: response.status,
            headers: response.headers,
            body: response.body ? JSON.parse(response.body) : undefined,
          };
        },
        async abort() {
          done = { aborted: true };
        },
      });
      return done;
    },
  };
}

async function open(opts) {
  const page = stubPage();
  const api = await mockApi(page, opts);
  return { page, api };
}

const ME = "/users/account/me/fetch/";

test("role mode fixes the clock before it routes anything", async () => {
  const { page } = await open({ role: 1 });
  assert.equal(page.log[0], `clock ${new Date(FIXED_NOW).toISOString()}`);
  assert.ok(page.log.indexOf(`route ${API}/**`) > 0);
});

test("each role is answered from its own recording, status included", async () => {
  for (const role of [1, 2, 3, 4, 5, 6]) {
    const { page, api } = await open({ role });
    const me = await page.send(ME);
    assert.equal(me.status, 200);
    assert.equal(me.body.role, role);
    assert.equal(me.headers["access-control-allow-origin"], "*");
    assert.deepEqual(api.unmatched, []);
  }
  const admin = await open({ role: 6 });
  assert.equal((await admin.page.send("/projects/projects_list/optimized/")).status, 400);
  const checker = await open({ role: 3 });
  assert.equal((await checker.page.send("/projects/1")).status, 404);
});

test("a POST is matched by the hash of its body, whatever the order of its keys", async () => {
  const entry = requests.find((r) => r.method === "POST" && r.body);
  assert.ok(entry, "the recording has a read-only POST");
  const reordered = JSON.stringify(Object.fromEntries(Object.entries(entry.body).reverse()));
  const { page } = await open({ role: 5 });
  const answer = await page.send(entry.path, { method: "POST", body: reordered });
  assert.notEqual(answer.status, 501);
  const other = await page.send(entry.path, { method: "POST", body: '{"not":"recorded"}' });
  assert.equal(other.status, 501);
});

test("lookup order: exact key, base key, longest prefix, recording", async () => {
  const path = "/task/?page=1&project_id=1&records=10&annotation_status=%5B%22unlabeled%22%5D";
  const key = requestKey({ method: "GET", url: path });
  const all = {
    [key]: { body: "exact" },
    "GET /task/": { body: "base" },
    "GET /ta*": { body: "short prefix" },
    "GET /task/?annotation*": { body: "long prefix" },
  };
  const answer = async (keys) => {
    const overrides = Object.fromEntries(keys.map((k) => [k, all[k]]));
    const { page } = await open({ role: 1, overrides });
    return (await page.send(path)).body;
  };
  assert.equal(await answer(Object.keys(all)), "exact");
  assert.equal(await answer(["GET /task/", "GET /ta*", "GET /task/?annotation*"]), "base");
  assert.equal(await answer(["GET /ta*", "GET /task/?annotation*"]), "long prefix");
  assert.equal(await answer(["GET /ta*"]), "short prefix");
  assert.ok(Array.isArray((await answer([])).result), "the recorded task list");
});

test("only a key ending in * is a prefix", async () => {
  // One character more than the request's key: cut by one, each would be a prefix of it.
  const { page } = await open({ role: 1, overrides: { [`GET ${ME}x`]: { body: "wrong" } } });
  assert.equal((await page.send(ME)).body.role, 1);
});

test("an override has status 200 by default, may carry a status and a delay, or be a function", async () => {
  const { page } = await open({
    role: 1,
    overrides: {
      "PATCH /users/account/update/": { body: { ok: true } },
      "DELETE /projects/1/": { status: 403, body: { detail: "no" } },
      "GET /slow/": { delayMs: 60, body: 1 },
      "POST /echo/": async (request) => ({ status: 201, body: JSON.parse(request.postData()) }),
      "POST /echo-default/": () => ({ body: 2 }),
    },
  });
  const patched = await page.send("/users/account/update/", { method: "PATCH", body: "{}" });
  assert.deepEqual([patched.status, patched.body], [200, { ok: true }]);
  assert.equal((await page.send("/projects/1/", { method: "DELETE" })).status, 403);
  const started = Date.now();
  await page.send("/slow/");
  assert.ok(Date.now() - started >= 50, "the answer waited");
  const echoed = await page.send("/echo/", { method: "POST", body: '{"a":1}' });
  assert.deepEqual([echoed.status, echoed.body], [201, { a: 1 }]);
  assert.equal((await page.send("/echo-default/", { method: "POST" })).status, 200);
});

test("a 204 answer has no body, although the recorder stores null for one", async () => {
  const { page } = await open({ role: 1, overrides: { "DELETE /bookmarks/1/": { status: 204, body: null } } });
  const answer = await page.send("/bookmarks/1/", { method: "DELETE" });
  assert.deepEqual([answer.status, answer.body], [204, undefined]);
});

test("strict mode answers 501, lists the request and fails expectNoUnmatched", async () => {
  const { page, api } = await open({ role: 5 });
  api.expectNoUnmatched();
  const answer = await page.send("/no/such/path/?b=2&a=1");
  assert.equal(answer.status, 501);
  assert.deepEqual(answer.body, { mockApi: "no fixture", key: "GET /no/such/path/?a=1&b=2" });
  await page.send("/data/instances/5/pipeline_dataset_stats/");
  assert.deepEqual(api.unmatched, ["GET /no/such/path/?a=1&b=2", "GET /data/instances/5/pipeline_dataset_stats/"]);
  assert.throws(() => api.expectNoUnmatched(), {
    message: "mockApi: no fixture for: GET /no/such/path/?a=1&b=2, GET /data/instances/5/pipeline_dataset_stats/",
  });
});

test("strict: false answers like the legacy mode and lists nothing", async () => {
  const { page, api } = await open({ role: 5, strict: false });
  assert.deepEqual((await page.send("/no/such/path/")).body, []);
  assert.deepEqual((await page.send("/no/such/path/", { method: "POST" })).body, {});
  assert.deepEqual(api.unmatched, []);
});

test("login and session behave as in the legacy mode, before any override or recording", async () => {
  const overrides = { [`GET ${ME}`]: { body: { role: 0 } } };
  const signIn = await open({ role: 1 });
  assert.deepEqual((await signIn.page.send("/users/auth/jwt/create", { method: "POST" })).body, {
    access: "a",
    refresh: "r",
  });
  const expired = await open({ role: 1, session: "expired", overrides });
  assert.equal((await expired.page.send(ME)).status, 401);
  const failing = await open({ role: 1, login: "fail" });
  assert.equal((await failing.page.send("/users/auth/jwt/create", { method: "POST" })).status, 401);
});

test("calls records each API request with its key and body, not the preflight", async () => {
  const { page, api } = await open({ role: 1, overrides: { "PATCH /users/account/update/": { body: {} } } });
  assert.equal((await page.send(ME, { method: "OPTIONS" })).status, 204);
  await page.send("/users/account/update/", { method: "PATCH", body: '{"a":1}' });
  assert.deepEqual(api.calls, [
    {
      method: "PATCH",
      key: requestKey({ method: "PATCH", url: "/users/account/update/", body: '{"a":1}' }),
      url: `${API}/users/account/update/`,
      body: '{"a":1}',
    },
  ]);
});

test("role mode aborts every host but localhost and api.test", async () => {
  const { page, api } = await open({ role: 1 });
  for (const origin of [
    "https://xlit-api.ai4bharat.org",
    "https://glossary-api.ai4bharat.org",
    "https://example.invalid",
    "http://api.test.example.invalid",
    "http://localhost.example.invalid",
  ]) {
    assert.deepEqual(await page.send("/anything", { method: "POST", origin }), { aborted: true }, origin);
  }
  // The served bundle and the mocked API stay as they are: no context route takes them.
  for (const origin of ["http://localhost:4173", "http://127.0.0.1:4173"]) {
    assert.equal(await page.send("/index.html", { origin }), null, origin);
  }
  assert.equal((await page.send(ME)).status, 200);
  assert.deepEqual(api.unmatched, []);
});

test("an override key matches with or without the trailing slash", async () => {
  const { page } = await open({
    role: 1,
    overrides: {
      "PATCH /users/account/update": { body: "no slash in the key" },
      "GET /projects/1/": { body: "slash in the key" },
      "GET /task?page=2": { body: "with a query" },
    },
  });
  assert.equal((await page.send("/users/account/update/", { method: "PATCH" })).body, "no slash in the key");
  assert.equal((await page.send("/projects/1")).body, "slash in the key");
  assert.equal((await page.send("/task/?page=2")).body, "with a query");
});

test("two overrides that differ only in the trailing slash are refused", async () => {
  await assert.rejects(open({ role: 1, overrides: { "GET /a": { body: 1 }, "GET /a/": { body: 2 } } }), {
    message: "mockApi: two overrides for GET /a",
  });
});

test("a * key keeps its slash, so it does not reach a neighbouring path", async () => {
  const { page } = await open({ role: 5, overrides: { "GET /task/*": { body: "under task" } } });
  assert.equal((await page.send("/task/99/")).body, "under task");
  assert.equal((await page.send("/tasks/")).status, 501);
});

test("a recorded path with a query that was not recorded has no answer", async () => {
  const { page } = await open({ role: 1 });
  assert.equal((await page.send("/projects/projects_list/optimized/")).status, 200);
  assert.equal((await page.send("/projects/projects_list/optimized/?archived_projects=true")).status, 501);
  assert.equal((await page.send(ME, { method: "POST" })).status, 501);
});

test("changing the fixture module does not change what mockApi answers", async () => {
  const shared = require("../fixtures/real/role-2.json")[`GET ${ME}`];
  const role = shared.body.role;
  shared.body.role = 99;
  try {
    const { page } = await open({ role: 2 });
    assert.equal((await page.send(ME)).body.role, 2);
  } finally {
    shared.body.role = role;
  }
});

test("options that would be ignored are refused", async () => {
  await assert.rejects(open({ role: 1, fixtures: {} }), { message: "mockApi: use overrides with role" });
  await assert.rejects(open({ role: 7 }), { message: "unknown role 7" });
  await assert.rejects(open({ overrides: {} }), { message: "mockApi: overrides and strict need a role" });
  await assert.rejects(open({ strict: false }), { message: "mockApi: overrides and strict need a role" });
});

test("the legacy mode answers as before and now returns the handle", async () => {
  const { page, api } = await open({ fixtures: { "GET /a": [1], "GET /b/": (request) => request.method() } });
  assert.deepEqual((await page.send("/a/")).body, [1]);
  assert.equal((await page.send("/b/")).body, "GET");
  assert.equal((await page.send(ME)).body.role, 5);
  assert.deepEqual((await page.send("/anything/")).body, []);
  assert.deepEqual((await page.send("/anything/", { method: "POST" })).body, {});
  assert.equal(await page.send("/languages", { origin: XLIT }), null);
  assert.deepEqual(page.log, [`route ${API}/**`]);
  assert.equal(api.calls.length, 5);
  assert.deepEqual(api.unmatched, []);
  api.expectNoUnmatched();
});
