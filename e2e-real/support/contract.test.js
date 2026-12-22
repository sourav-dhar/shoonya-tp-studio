// The contract comparison: it must never pass because it compared nothing, and it must never send a request that is not
// a read to the preview.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { compareRole } = require("./contract");
const { requestKey } = require("../../e2e/support/requestKey");

const API = "http://localhost:8010";
const entry = (path, over) => ({ key: `GET ${path}`, method: "GET", path, roles: [1], readOnly: true, ...over });
const answer = (body, status = 200, type = "application/json") => ({ status, type, text: body === null ? "" : JSON.stringify(body) });

function compare(fixture, requests, answers) {
  const sent = [];
  const send = async (request) => {
    sent.push(request.key);
    return answers[request.key];
  };
  return compareRole({ role: 1, api: API, fixture, requests, send }).then((result) => ({ ...result, sent }));
}

test("equal shapes give no difference and count what was compared", async () => {
  const fixture = { "GET /b/": { status: 200, body: [{ id: 1 }] }, "GET /a/": { status: 200, body: { id: 1, name: "x" } } };
  const result = await compare(fixture, [entry("/a/"), entry("/b/")], { "GET /a/": answer({ id: 2, name: "y" }), "GET /b/": answer([{ id: 9 }, { id: 8 }]) });
  assert.deepEqual(result.diffs, []);
  assert.equal(result.compared, 2);
  assert.deepEqual(result.sent, ["GET /a/", "GET /b/"], "keys in order");
});

test("a missing or empty fixture fails instead of passing", async () => {
  for (const fixture of [undefined, null, {}, []]) {
    await assert.rejects(compare(fixture, [], {}), /no fixtures for role 1/);
  }
});

test("a changed shape and a changed status are each named", async () => {
  const fixture = { "GET /a/": { status: 200, body: { id: 1 } } };
  const result = await compare(fixture, [entry("/a/")], { "GET /a/": answer({ id: "1", extra: true }, 403) });
  assert.deepEqual(result.diffs, [
    "GET /a/: status 200 -> 403",
    "GET /a/ $.extra: expected missing, live boolean",
    "GET /a/ $.id: expected number, live string",
  ]);
});

test("a live answer that is not JSON is a difference, and 204 matches only 204", async () => {
  const fixture = { "GET /a/": { status: 200, body: {} }, "GET /b/": { status: 204, body: null } };
  const same = await compare(fixture, [entry("/a/"), entry("/b/")], { "GET /a/": answer({}, 200, "text/html"), "GET /b/": answer(null, 204, "unknown") });
  assert.deepEqual(same.diffs, ["GET /a/: live not JSON"]);
  const broken = await compare({ "GET /a/": fixture["GET /a/"] }, [entry("/a/")], { "GET /a/": { status: 200, type: "application/json", text: "<" } });
  assert.deepEqual(broken.diffs, ["GET /a/: live not JSON"]);
});

test("a key without a request, a request that is not read-only and a key that does not match are never sent", async () => {
  const cases = [
    [{ "GET /a/": { status: 200, body: {} } }, []],
    [{ "GET /a/": { status: 200, body: {} } }, [entry("/a/", { readOnly: false })]],
    [{ "GET /projects/1/archive/": { status: 200, body: {} } }, [entry("/projects/1/archive/")]],
    [{ "GET /a/": { status: 200, body: {} } }, [entry("/a/", { path: "/other/" })]],
    [{ "GET /a/": { status: 200, body: {} } }, [entry("/a/", { method: "DELETE" })]],
  ];
  for (const [fixture, requests] of cases) {
    const result = await compare(fixture, requests, {});
    assert.deepEqual(result.sent, [], JSON.stringify(requests));
    assert.equal(result.diffs.length, 1);
    assert.match(result.diffs[0], /: not sent \(/);
    assert.equal(result.compared, 0);
  }
});

test("a path that would leave the API's origin is never sent (the token would go with it)", async () => {
  for (const path of ["@example.com/a/", ".example.com/a/"]) {
    // the key matches the request, so only the check of the path can refuse it
    const request = entry(path, { key: requestKey({ method: "GET", url: path }) });
    const result = await compare({ [request.key]: { status: 200, body: {} } }, [request], {});
    assert.deepEqual(result.sent, [], path);
    assert.match(result.diffs[0], /: not sent \(/);
  }
});

test("a recorded non-empty array that is live empty is a difference, at any depth", async () => {
  const fixture = { "GET /a/": { status: 200, body: [{ id: 1, tags: [{ n: [1] }], none: [] }] } };
  const run = (body) => compare(fixture, [entry("/a/")], { "GET /a/": answer(body) }).then((result) => result.diffs);
  assert.deepEqual(await run([]), ["GET /a/ $: recorded a non-empty array, live empty"]);
  assert.deepEqual(await run([{ id: 2, tags: [], none: [] }]), ["GET /a/ $[].tags: recorded a non-empty array, live empty"]);
  assert.deepEqual(await run([{ id: 2, tags: [{ n: [] }], none: [] }]), ["GET /a/ $[].tags[].n: recorded a non-empty array, live empty"]);
  // Filled in one element is enough; recorded empty and live filled stays allowed.
  assert.deepEqual(await run([{ id: 2, tags: [], none: [1] }, { id: 3, tags: [{ n: [2] }], none: [] }]), []);
});

test("an emptied array is found beside null and inside arrays of arrays", async () => {
  const fixture = { "GET /a/": { status: 200, body: { x: [null, [1]], y: [[1]] } } };
  const { diffs } = await compare(fixture, [entry("/a/")], { "GET /a/": answer({ x: [null, []], y: [[]] }) });
  assert.deepEqual(diffs, ["GET /a/ $.x[]: recorded a non-empty array, live empty", "GET /a/ $.y[]: recorded a non-empty array, live empty"]);
});

test("every read-only request of the role must have a fixture, except the one that does not answer JSON", async () => {
  const notJson = entry("/data/instances/5/pipeline_dataset_stats/");
  const requests = [entry("/a/"), entry("/b/"), notJson, entry("/write/", { readOnly: false }), entry("/other-role/", { roles: [2] })];
  const fixture = { "GET /a/": { status: 200, body: {} } };
  const { diffs } = await compare(fixture, requests, { "GET /a/": answer({}) });
  assert.deepEqual(diffs, ["GET /b/: no fixture for role 1"]);
});
