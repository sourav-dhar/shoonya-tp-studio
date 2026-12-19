// Tests of scripts/fixtures/classify.js and requests.js: which requests may be replayed, and how requests.json is merged.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { READ_ONLY_POST_SEGMENTS, NEVER_READ_ONLY, isReadOnly } = require("./classify");
const { stableStringify, mergeRequests } = require("./requests");

const SEGMENTS = [
  "get_analytics",
  "user_analytics",
  "cumulative_tasks_count",
  "cumulative_tasks_count_all",
  "periodical_tasks_count",
  "performance_analytics_data",
  "get_data_items",
  "project_analytics",
  "quality_reports",
];

test("GET and HEAD are read-only", () => {
  assert.equal(isReadOnly("GET", "/projects/"), true);
  assert.equal(isReadOnly("get", "/projects/7/?a=1"), true);
  assert.equal(isReadOnly("HEAD", "/projects/"), true);
});

test("the nine read-only POST segments", () => {
  assert.deepEqual([...READ_ONLY_POST_SEGMENTS].sort(), [...SEGMENTS].sort());
  for (const segment of SEGMENTS) {
    assert.equal(isReadOnly("POST", `/workspaces/3/${segment}/`), true, segment);
    assert.equal(isReadOnly("POST", `/workspaces/3/${segment}`), true, `${segment} without slash`);
    assert.equal(isReadOnly("POST", `/workspaces/3/${segment}/?metainfo=true`), true, `${segment} with query`);
  }
  assert.equal(isReadOnly("POST", "/workspaces/3/cumulative_tasks_count_all/?metainfo=true"), true);
});

test("an unlisted POST is not read-only, and a segment must match exactly", () => {
  assert.equal(isReadOnly("POST", "/projects/"), false);
  assert.equal(isReadOnly("POST", "/users/auth/jwt/create"), false);
  assert.equal(isReadOnly("POST", "/a/user_analytics_extra/"), false);
  assert.equal(isReadOnly("POST", "/a/my_user_analytics/"), false);
  // A listed word earlier in the path does not count: only the last segment does.
  assert.equal(isReadOnly("POST", "/get_analytics/delete_everything/"), false);
});

test("send, schedule, export and publish are never read-only", () => {
  for (const path of [
    "/organizations/1/send_user_analytics/",
    "/workspaces/2/send_user_analytics/",
    "/functions/schedule_project_reports_email",
    "/users/5/schedule_mail/",
    "/projects/7/project_export/",
    "/projects/7/project_publish/",
  ]) {
    assert.equal(isReadOnly("POST", path), false, path);
  }
  assert.ok(NEVER_READ_ONLY.length >= 4);
});

test("the never-read-only patterns win even over a listed segment", () => {
  const widened = [...READ_ONLY_POST_SEGMENTS, "send_user_analytics", "schedule_mail", "project_export", "project_publish"];
  for (const segment of ["send_user_analytics", "schedule_mail", "project_export", "project_publish"]) {
    assert.equal(isReadOnly("POST", `/x/${segment}/`, widened), false, segment);
  }
  assert.equal(isReadOnly("POST", "/x/get_analytics/", widened), true);
});

test("PATCH, PUT, DELETE are never read-only", () => {
  for (const method of ["PATCH", "PUT", "DELETE", "OPTIONS"]) {
    assert.equal(isReadOnly(method, "/workspaces/3/get_analytics/"), false, method);
    assert.equal(isReadOnly(method, "/projects/"), false, method);
  }
});

test("mergeRequests unions roles and sorts", () => {
  const { entries, dropped } = mergeRequests(
    [],
    [
      { method: "GET", url: "http://localhost:8010/b/", role: 5 },
      { method: "GET", url: "http://localhost:8010/b/", role: 1 },
      { method: "GET", url: "http://localhost:8010/b/", role: 5 },
      { method: "GET", url: "http://localhost:8010/a/?z=1&y=2", role: 2 },
    ]
  );
  assert.deepEqual(dropped, []);
  assert.deepEqual(entries, [
    { key: "GET /a/?y=2&z=1", method: "GET", path: "/a/?z=1&y=2", roles: [2], readOnly: true },
    { key: "GET /b/", method: "GET", path: "/b/", roles: [1, 5], readOnly: true },
  ]);
});

test("mergeRequests keeps the parsed body of a request that had one", () => {
  const { entries } = mergeRequests(
    [],
    [
      { method: "POST", url: "/workspaces/3/get_analytics/", body: '{"b":1,"a":{"d":1,"c":2}}', role: 5 },
      { method: "POST", url: "/projects/", body: "raw=text", role: 5 },
      { method: "POST", url: "/projects/empty/", body: "", role: 5 },
    ]
  );
  const byPath = Object.fromEntries(entries.map((e) => [e.path, e]));
  assert.deepEqual(byPath["/workspaces/3/get_analytics/"].body, { a: { c: 2, d: 1 }, b: 1 });
  assert.equal(byPath["/projects/"].body, "raw=text");
  assert.equal("body" in byPath["/projects/empty/"], false);
  assert.match(byPath["/workspaces/3/get_analytics/"].key, / #[0-9a-f]{10}$/);
});

test("mergeRequests does not depend on the order of the observations", () => {
  const a = { method: "GET", url: "/x/?b=2&a=1", role: 1 };
  const b = { method: "GET", url: "/x/?a=1&b=2", role: 2 };
  assert.deepEqual(mergeRequests([], [a, b]).entries, mergeRequests([], [b, a]).entries);
});

test("mergeRequests keeps an existing readOnly and note", () => {
  const previous = [
    { key: "GET /a/", method: "GET", path: "/a/", roles: [5], readOnly: false, note: "kept by hand" },
    { key: "GET /b/", method: "GET", path: "/b/", roles: [5], readOnly: true },
  ];
  const { entries } = mergeRequests(previous, [
    { method: "GET", url: "/a/", role: 1 },
    { method: "GET", url: "/b/", role: 1 },
  ]);
  assert.deepEqual(entries[0], { key: "GET /a/", method: "GET", path: "/a/", roles: [1], readOnly: false, note: "kept by hand" });
  assert.equal(entries[1].readOnly, true);
  assert.equal("note" in entries[1], false);
});

test("mergeRequests drops keys not seen and lists them", () => {
  const previous = [
    { key: "GET /gone/", method: "GET", path: "/gone/", roles: [5], readOnly: true },
    { key: "GET /also-gone/", method: "GET", path: "/also-gone/", roles: [5], readOnly: true },
    { key: "GET /kept/", method: "GET", path: "/kept/", roles: [5], readOnly: true },
  ];
  const { entries, dropped } = mergeRequests(previous, [{ method: "GET", url: "/kept/", role: 5 }]);
  assert.deepEqual(entries.map((e) => e.key), ["GET /kept/"]);
  assert.deepEqual(dropped, ["GET /also-gone/", "GET /gone/"]);
});

test("a new mutation gets the note", () => {
  const { entries } = mergeRequests([], [
    { method: "POST", url: "/organizations/1/send_user_analytics/", body: { a: 1 }, role: 5 },
    { method: "PATCH", url: "/projects/7/", body: { a: 1 }, role: 5 },
  ]);
  for (const entry of entries) {
    assert.equal(entry.readOnly, false);
    assert.equal(entry.note, "mutation: not recorded; tests give an override");
  }
});

test("stableStringify sorts only the top level", () => {
  const text = stableStringify({ b: { z: 1, a: 2 }, a: 1 });
  assert.equal(text, '{\n  "a": 1,\n  "b": {\n    "z": 1,\n    "a": 2\n  }\n}\n');
});

test("stableStringify ends with a newline and keeps array order", () => {
  assert.equal(stableStringify([{ b: 1, a: 2 }, 1]), '[\n  {\n    "b": 1,\n    "a": 2\n  },\n  1\n]\n');
  assert.ok(stableStringify({}).endsWith("\n"));
});
