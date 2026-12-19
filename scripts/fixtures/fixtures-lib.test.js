// Tests of scripts/fixtures/classify.js and requests.js: which requests may be replayed, and how requests.json is merged.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { READ_ONLY_POST_SEGMENTS, NEVER_READ_ONLY, isReadOnly } = require("./classify");
const { stableStringify, mergeRequests, isReplayable } = require("./requests");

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
    assert.equal(isReadOnly("POST", `/x/${segment}/`, { allowedPosts: widened }), false, segment);
  }
  assert.equal(isReadOnly("POST", "/x/get_analytics/", { allowedPosts: widened }), true);
});

// The pinned backend has GET routes that change state (read from its route table: backend-routes.test.js).
const MUTATING_GETS = [
  "/projects/5/archive/",
  "/projects/5/project_export/",
  "/projects/5/project_publish/",
  "/projects/5/pull_new_items/",
  "/projects/5/change_task_language_field_to_project_target_language/",
  "/data/instances/3/remove_duplicates_from_dataset_instance/?deduplicate_fields_list=a",
  "/tasks/stopping_celery_tasks/",
  "/tasks/resume_celery_task/",
  "/tasks/delete_celery_task/",
];

test("mutating GET and HEAD routes of the backend are never read-only", () => {
  for (const path of MUTATING_GETS) {
    assert.equal(isReadOnly("GET", path), false, `GET ${path}`);
    assert.equal(isReadOnly("HEAD", path), false, `HEAD ${path}`);
    assert.equal(isReadOnly("get", path.replace(/\/$/, "")), false, `get ${path} without a slash`);
  }
  // the deny list is about the last segment: ordinary reads that merely mention a word stay reads
  assert.equal(isReadOnly("GET", "/projects/5/archived_projects/"), true);
  assert.equal(isReadOnly("GET", "/archive/5/details/"), true);
  assert.equal(isReadOnly("GET", "/tasks/get_celery_tasks/"), true);
});

test("a body that asks to send mail makes an allowed POST not read-only", () => {
  const path = "/organizations/1/user_analytics/";
  assert.equal(isReadOnly("POST", path, { body: { send_mail: true } }), false);
  assert.equal(isReadOnly("POST", path, { body: '{"send_mail":"yes","x":1}' }), false);
  assert.equal(isReadOnly("POST", path, { body: { send_mail: 1 } }), false);
  assert.equal(isReadOnly("POST", path, { body: { send_reports: false } }), false);
  assert.equal(isReadOnly("POST", path, { body: { filters: { send_mail: true } } }), false);
  assert.equal(isReadOnly("POST", path, { body: { send_mail: false, a: 1 } }), true);
  assert.equal(isReadOnly("POST", path, { body: "not json" }), true);
  assert.equal(isReadOnly("POST", path, { body: null }), true);
  assert.equal(isReadOnly("POST", path), true);
});

test("mergeRequests passes the body to the classifier", () => {
  const { entries } = mergeRequests([], [
    { method: "POST", url: "/organizations/1/user_analytics/", body: { send_mail: true }, role: 5 },
    { method: "POST", url: "/organizations/1/user_analytics/", body: { send_mail: false }, role: 5 },
  ]);
  assert.deepEqual(entries.map((e) => e.readOnly).sort(), [false, true]);
});

test("mergeRequests flips a stale readOnly: true when the classifier now says no", () => {
  const previous = [
    { key: "GET /projects/1/archive/", method: "GET", path: "/projects/1/archive/", roles: [5], readOnly: true },
    { key: "GET /projects/1/", method: "GET", path: "/projects/1/", roles: [5], readOnly: true },
  ];
  const { entries, flipped } = mergeRequests(previous, [
    { method: "GET", url: "/projects/1/archive/", role: 5 },
    { method: "GET", url: "/projects/1/", role: 5 },
  ]);
  const archive = entries.find((e) => e.path === "/projects/1/archive/");
  assert.equal(archive.readOnly, false);
  assert.equal(archive.note, "mutation: not recorded; tests give an override");
  assert.deepEqual(flipped, ["GET /projects/1/archive/"]);
  assert.equal(entries.find((e) => e.path === "/projects/1/").readOnly, true);
});

test("a false readOnly never becomes true", () => {
  const previous = [{ key: "GET /a/", method: "GET", path: "/a/", roles: [5], readOnly: false, note: "by hand" }];
  const { entries, flipped } = mergeRequests(previous, [{ method: "GET", url: "/a/", role: 5 }]);
  assert.equal(entries[0].readOnly, false);
  assert.deepEqual(flipped, []);
});

test("isReplayable asks the classifier again at replay time", () => {
  assert.equal(isReplayable({ method: "GET", path: "/projects/1/archive/", readOnly: true }), false);
  assert.equal(isReplayable({ method: "GET", path: "/projects/1/", readOnly: true }), true);
  assert.equal(isReplayable({ method: "GET", path: "/projects/1/", readOnly: false }), false);
  assert.equal(isReplayable({ method: "POST", path: "/o/1/user_analytics/", body: { send_mail: true }, readOnly: true }), false);
  assert.equal(isReplayable({ method: "POST", path: "/o/1/user_analytics/", body: { a: 1 }, readOnly: true }), true);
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

// ---- percent-escapes (3.0-4b1 review): the server decodes a path segment, so the classifier must as well ---------------

test("a percent-escaped segment is classed like its decoded form", () => {
  assert.equal(isReadOnly("GET", "/projects/1/%61rchive/"), false);
  assert.equal(isReadOnly("GET", "/projects/1/archiv%65"), false);
  assert.equal(isReadOnly("GET", "/projects/1/%70roject_export/"), false);
  assert.equal(isReadOnly("POST", "/organizations/1/%73end_user_analytics/"), false);
  assert.equal(isReadOnly("POST", "/workspaces/3/%67et_analytics/"), true, "a listed read is still a read when escaped");
  assert.equal(isReadOnly("GET", "/projects/1/"), true);
  assert.equal(isReadOnly("GET", "/task/?annotation_status=%5B%22unlabeled%22%5D"), true, "escapes in the query are ordinary");
});

test("an undecodable segment, an encoded slash or an encoded dot segment is never read-only", () => {
  for (const path of ["/projects/%E0%A4%A/", "/a/%2f/b/", "/a/%2F/b/", "/a/%5c/b/", "/a/%2e%2e/archive/", "/a/%2E/b/", "/a/.%2e/b", "/a/..%2farchive/"]) {
    assert.equal(isReadOnly("GET", path), false, path);
    assert.equal(isReadOnly("POST", `${path}get_analytics/`), false, `${path} + POST`);
  }
});
