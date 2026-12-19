// Tests of the GET routes of the pinned backend: every GET-capable route is classified by hand (`mutating`), and the
// classifier must agree. A new mutating GET after a backend bump fails here instead of being replayed by the recorder.
//   npm run test:scripts
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { extractGetRoutes, compare, readSnapshot } = require("./backend-routes");
const { isReadOnly } = require("./classify");

const ROOT = path.join(__dirname, "..", "..");
const pinned = fs.readFileSync(path.join(ROOT, "ops", "ci", "core-ref"), "utf8").trim();
const snapshot = readSnapshot();

test("the snapshot is of the pinned backend sha", () => {
  assert.equal(snapshot.coreRef, pinned, "ops/ci/core-ref moved: run scripts/fixtures/backend-routes.js <clone> --write and judge the new routes");
  assert.ok(snapshot.routes.length > 30);
});

test("every route is judged by hand", () => {
  for (const route of snapshot.routes) {
    assert.equal(typeof route.mutating, "boolean", `${route.file} ${route.view}: mutating must be true or false`);
  }
  assert.ok(snapshot.routes.some((r) => r.mutating), "the backend has mutating GET routes");
});

test("the classifier agrees with the snapshot for every GET route", () => {
  for (const route of snapshot.routes) {
    const url = `/api/1/${route.urlPath}/`;
    assert.equal(isReadOnly("GET", url), !route.mutating, `GET ${url} (${route.file} ${route.view})`);
    assert.equal(isReadOnly("HEAD", url), !route.mutating, `HEAD ${url}`);
  }
});

test("the nine mutating GET routes of the pinned backend are the ones the deny list names", () => {
  const names = snapshot.routes.filter((r) => r.mutating).map((r) => r.urlPath).sort();
  assert.deepEqual(names, [
    "archive",
    "change_task_language_field_to_project_target_language",
    "delete_celery_task",
    "project_export",
    "project_publish",
    "pull_new_items",
    "remove_duplicates_from_dataset_instance",
    "resume_celery_task",
    "stopping_celery_tasks",
  ]);
});

// The pinned clone (next to this checkout as `backend-preview`, or named by SHOONYA_CORE_DIR) is not in CI; where it is
// present, the snapshot must match what its code really routes.
const clone = process.env.SHOONYA_CORE_DIR || path.join(ROOT, "..", "backend-preview");
let cloneSha = null;
if (fs.existsSync(path.join(clone, "backend"))) {
  const r = spawnSync("git", ["-C", clone, "rev-parse", "HEAD"], { encoding: "utf8" });
  cloneSha = r.status === 0 ? r.stdout.trim() : null;
}

test(
  "the snapshot matches the routes of the pinned backend clone",
  { skip: cloneSha === pinned ? false : "no clone of the pinned backend sha here (SHOONYA_CORE_DIR)" },
  () => {
    const diff = compare(extractGetRoutes(clone), snapshot);
    assert.deepEqual(diff, { missing: [], stale: [] });
  }
);

test("compare reports new and gone routes", () => {
  const extracted = [{ file: "a/views.py", view: "x", urlPath: "x" }, { file: "a/views.py", view: "new", urlPath: "new" }];
  const snap = { routes: [{ file: "a/views.py", view: "x", urlPath: "x" }, { file: "a/views.py", view: "old", urlPath: "old" }] };
  assert.deepEqual(compare(extracted, snap), { missing: ["a/views.py new new"], stale: ["a/views.py old old"] });
});

test("extractGetRoutes finds GET actions and api_view functions in a fake backend", () => {
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "core-"));
  fs.mkdirSync(path.join(dir, "backend", "demo"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "backend", "demo", "views.py"),
    [
      "class V:",
      "    @action(detail=True, methods=[\"POST\", \"GET\"], url_path=\"wipe\")",
      "    @is_owner",
      "    def wipe(self, request): pass",
      "    @action(detail=True, methods=[\"POST\"])",
      "    def only_post(self, request): pass",
      "    @action(detail=False, name=\"default is GET\")",
      "    def listing(self, request): pass",
      "@api_view([\"GET\"])",
      "def ping(request): pass",
      "@api_view([\"POST\"])",
      "def push(request): pass",
      "",
    ].join("\n")
  );
  fs.writeFileSync(path.join(dir, "backend", "demo", "urls.py"), 'urlpatterns = [path("do_ping/", ping)]\n');
  assert.deepEqual(
    extractGetRoutes(dir).map((r) => `${r.view}:${r.urlPath}`),
    ["wipe:wipe", "listing:listing", "ping:do_ping"]
  );
});
